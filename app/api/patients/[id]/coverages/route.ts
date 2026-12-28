import { z } from 'zod';
import { dateStr, found, route, text } from '@/lib/api';
import { db } from '@/lib/db';

export const POST = route('claim.write', async ({ id, body, log }) => {
  const b = await body(z.object({ payerId: text(40), memberNo: text(50), relationship: z.enum(['Member', 'Dependent']), validUntil: dateStr.nullish().or(z.literal('')).transform(v => (v ? new Date(v) : null)) }));
  await db.$transaction(async tx => {
    found(await tx.payer.findFirst({ where: { id: b.payerId, active: true } }), 'Payer');
    const c = await tx.coverage.create({ data: { ...b, patientId: id } });
    await log('coverage.create', 'Coverage', c.id, { patientId: id }, tx);
  });
});

export const DELETE = route('claim.write', async ({ id, body, log }) => {
  const { coverageId } = await body(z.object({ coverageId: text(40) }));
  await db.$transaction(async tx => {
    await tx.coverage.update({ where: { id: coverageId, patientId: id }, data: { active: false } });
    await log('coverage.remove', 'Coverage', coverageId, { patientId: id }, tx);
  });
});
