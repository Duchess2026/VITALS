import { found, HttpError, type Tx } from './api';

/** Loads an encounter the physician owns and may still edit, locking it against a concurrent signature. */
export async function editable(tx: Tx, id: string, userId: string) {
  await tx.$queryRaw`SELECT "id" FROM "Encounter" WHERE "id" = ${id} FOR UPDATE`;
  const e = found(await tx.encounter.findUnique({ where: { id }, include: { diagnoses: true, _count: { select: { orders: true, prescriptions: true } } } }), 'Encounter');
  if (e.providerId !== userId) throw new HttpError(403, 'Only the physician who opened this encounter can change it.');
  if (e.status !== 'IN_PROGRESS') throw new HttpError(409, 'This note is signed. Add an addendum instead.');
  return e;
}
