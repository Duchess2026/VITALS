import { z } from 'zod';
import { found, HttpError, patientBrief, route, text } from '@/lib/api';
import { db } from '@/lib/db';

/** Patients with charges that have not been invoiced. */
export const GET = route('billing.write', async () => ({
  patients: await db.patient.findMany({ where: { charges: { some: { invoiceId: null } } }, orderBy: { lastName: 'asc' }, select: { ...patientBrief, charges: { where: { invoiceId: null }, orderBy: { createdAt: 'asc' } } } }),
}));

export const POST = route('billing.write', async ({ body, log }) => {
  const b = await body(z.object({ patientId: text(40), serviceId: text(40), quantity: z.coerce.number().int().min(1).max(1000) }));
  await db.$transaction(async tx => {
    const s = found(await tx.service.findFirst({ where: { id: b.serviceId, active: true } }), 'Service');
    // Consultations, tests and medicines are charged when they happen; adding them here would bill twice.
    if (s.category !== 'PROCEDURE' && s.category !== 'OTHER') throw new HttpError(400, 'This service is charged automatically.');
    const c = await tx.charge.create({ data: { patientId: b.patientId, description: s.name, quantity: b.quantity, unitPrice: s.price, source: 'cashier' } });
    await log('charge.create', 'Charge', c.id, { patientId: b.patientId }, tx);
  });
});
