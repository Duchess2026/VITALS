import { z } from 'zod';
import { HttpError, optText, route, text, type Tx } from '@/lib/api';
import type { SessionUser } from '@/lib/auth';
import { chartAccess } from '@/lib/care';
import { db } from '@/lib/db';
import { notifyPermission, notifyUsers } from '@/lib/notify';

const EMERGENCY_MS = 8 * 3600_000;

async function mayManage(user: SessionUser, patientId: string) {
  if (user.permissions.includes('careteam.write')) return;
  if (!user.permissions.includes('encounter.write')) throw new HttpError(403, 'Your role does not allow this action.');
  // Emergency access is temporary, so it must not be usable to grant lasting access.
  const access = await chartAccess(user, patientId);
  if (!access || access === 'emergency') throw new HttpError(403, 'Only a care team physician or the institute administrator can change the care team.');
}
const clinician = (tx: Tx, id: string) => tx.user.findFirst({ where: { id, status: 'ACTIVE', role: { permissions: { some: { permission: { key: 'chart.read' } } } } } });

/** Clinicians who can be added. */
export const GET = route(['careteam.write', 'encounter.write'], async () => ({
  staff: await db.user.findMany({ where: { status: 'ACTIVE', role: { permissions: { some: { permission: { key: 'chart.read' } } } } }, orderBy: { fullName: 'asc' }, select: { id: true, fullName: true, role: { select: { name: true } } } }),
}));

export const POST = route(['careteam.write', 'encounter.write'], async ({ id, user, body, log }) => {
  await mayManage(user, id);
  const b = await body(z.object({ userId: text(40), reason: optText(200) }));
  await db.$transaction(async tx => {
    if (!await clinician(tx, b.userId)) throw new HttpError(400, 'Choose a physician or nurse.');
    if (await tx.careTeamMember.findFirst({ where: { patientId: id, userId: b.userId, endedAt: null, emergency: false } })) throw new HttpError(409, 'This person is already on the care team.');
    await tx.careTeamMember.create({ data: { ...b, patientId: id, addedById: user.id } });
    await notifyUsers(tx, [b.userId], { title: 'You were added to a care team', link: `/patients/${id}` });
    await log('careteam.add', 'Patient', id, { userId: b.userId }, tx);
  });
});

export const DELETE = route(['careteam.write', 'encounter.write'], async ({ id, user, body, log }) => {
  await mayManage(user, id);
  const { memberId } = await body(z.object({ memberId: text(40) }));
  await db.$transaction(async tx => {
    await tx.careTeamMember.update({ where: { id: memberId, patientId: id, endedAt: null }, data: { endedAt: new Date() } });
    await log('careteam.remove', 'Patient', id, { memberId }, tx);
  });
});

/** Emergency access: immediate, temporary, needs a reason, and is reported to the auditors. */
export const PUT = route('chart.read', async ({ id, user, body, log }) => {
  const { reason } = await body(z.object({ reason: z.string().trim().min(10, 'must explain the emergency (at least 10 characters)').max(300) }));
  await db.$transaction(async tx => {
    await tx.careTeamMember.create({ data: { patientId: id, userId: user.id, emergency: true, reason, expiresAt: new Date(Date.now() + EMERGENCY_MS), addedById: user.id } });
    await log('careteam.emergency', 'Patient', id, { reason }, tx);
    await notifyPermission(tx, 'audit.read', { title: `Emergency chart access by ${user.fullName}`, body: reason, link: `/audit?q=careteam.emergency` });
  });
});
