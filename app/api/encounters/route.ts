import { z } from 'zod';
import { found, HttpError, patientBrief, route, text } from '@/lib/api';
import { requireChart } from '@/lib/care';
import { db } from '@/lib/db';
import { dayRange, today } from '@/lib/time';

/** The physician's worklist: patients waiting for them, open notes and recently signed notes. */
export const GET = route('encounter.write', async ({ user }) => {
  const brief = { patient: { select: patientBrief }, department: { select: { name: true } } };
  const [waiting, open, signed] = await Promise.all([
    db.appointment.findMany({ where: { startsAt: dayRange(today()), status: 'CHECKED_IN', OR: [{ providerId: user.id }, { providerId: null, departmentId: user.departmentId ?? '' }] },
      orderBy: { checkedInAt: 'asc' }, include: { ...brief, vitals: { select: { id: true } } } }),
    db.encounter.findMany({ where: { providerId: user.id, status: 'IN_PROGRESS' }, orderBy: { startedAt: 'desc' }, include: brief }),
    db.encounter.findMany({ where: { providerId: user.id, signedAt: { not: null } }, orderBy: { signedAt: 'desc' }, take: 20, include: brief }),
  ]);
  return { waiting, open, signed };
});

export const POST = route('encounter.write', async ({ user, body, log }) => {
  const b = await body(z.union([z.object({ appointmentId: text(40) }), z.object({ patientId: text(40) })]));
  if ('patientId' in b) await requireChart(user, b.patientId);
  return db.$transaction(async tx => {
    let patientId: string, departmentId: string | null, appointmentId: string | null = null;
    if ('appointmentId' in b) {
      const a = found(await tx.appointment.findUnique({ where: { id: b.appointmentId } }), 'Appointment');
      if (a.providerId && a.providerId !== user.id) throw new HttpError(403, 'This patient is booked with another physician.');
      const { count } = await tx.appointment.updateMany({ where: { id: a.id, status: 'CHECKED_IN' }, data: { status: 'IN_CONSULTATION', providerId: user.id } });
      if (!count) throw new HttpError(409, 'This patient is not waiting any more. Refresh the list.');
      ({ patientId, departmentId } = a); appointmentId = a.id;
    } else ({ patientId } = b), departmentId = user.departmentId;
    if (!departmentId) throw new HttpError(400, 'Your account has no department. Ask an administrator to set one.');
    const e = await tx.encounter.create({ data: { patientId, departmentId, appointmentId, providerId: user.id } });
    await log('encounter.open', 'Encounter', e.id, { patientId }, tx);
    return { id: e.id };
  });
});
