import { randomInt } from 'node:crypto';
import { found, HttpError, route } from '@/lib/api';
import { hash } from '@/lib/auth';
import { db } from '@/lib/db';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', VALID_MS = 72 * 3600_000;

/** Issues a one-time activation code to hand to the patient after checking their identity. Also resets a forgotten password. */
export const POST = route('patient.write', async ({ id, log }) => {
  const p = found(await db.patient.findUnique({ where: { id } }), 'Patient');
  if (p.status === 'DECEASED') throw new HttpError(409, 'Portal access cannot be given for this record.');
  const code = Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  const data = { activationHash: hash(`activate:${id}:${code}`), activationExpires: new Date(Date.now() + VALID_MS), active: true, failedLogins: 0, lockedUntil: null, passwordHash: null };
  await db.$transaction(async tx => {
    const a = await tx.portalAccount.upsert({ where: { patientId: id }, create: { patientId: id, ...data }, update: data });
    await tx.portalSession.deleteMany({ where: { accountId: a.id } });
    await log('portal.invite', 'Patient', id, undefined, tx);
  });
  return { code, patientNo: p.patientNo };
});

export const DELETE = route('patient.write', async ({ id, log }) => {
  await db.$transaction(async tx => {
    const a = await tx.portalAccount.update({ where: { patientId: id }, data: { active: false, activationHash: null } });
    await tx.portalSession.deleteMany({ where: { accountId: a.id } });
    await log('portal.disable', 'Patient', id, undefined, tx);
  });
});
