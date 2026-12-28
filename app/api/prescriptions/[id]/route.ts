import { z } from 'zod';
import { found, HttpError, lockRow, route, text } from '@/lib/api';
import { db } from '@/lib/db';
import { notifyPermission, notifyUsers } from '@/lib/notify';

export const PATCH = route(['rx.dispense', 'encounter.write'], async ({ id, user, can, body, log }) => {
  const b = await body(z.discriminatedUnion('action', [
    z.object({ action: z.literal('dispense'), quantity: z.coerce.number().int().min(1).optional() }), z.object({ action: z.literal('close'), reason: text(300) }), z.object({ action: z.literal('reject'), reason: text(300) }), z.object({ action: z.literal('cancel') }),
  ]));
  await db.$transaction(async tx => {
    await lockRow(tx, 'Prescription', id);
    const p = found(await tx.prescription.findUnique({ where: { id }, include: { medication: true, encounter: true } }), 'Prescription');
    const allowed = ['dispense'].includes(b.action) ? ['PENDING', 'PARTIALLY_DISPENSED'] : b.action === 'close' ? ['PARTIALLY_DISPENSED'] : ['PENDING'];
    if (!allowed.includes(p.status)) throw new HttpError(409, 'This prescription was already processed.');
    if (b.action === 'cancel') {
      if (p.encounter.providerId !== user.id) throw new HttpError(403, 'Only the prescribing physician can cancel this.');
      await tx.prescription.update({ where: { id }, data: { status: 'CANCELLED' } });
    } else {
      if (!can('rx.dispense')) throw new HttpError(403, 'Your role does not allow this action.');
      if (!p.encounter.signedAt) throw new HttpError(409, 'The consultation is not signed yet.');
      if (b.action === 'reject' || b.action === 'close') {
        await tx.prescription.update({ where: { id }, data: { status: b.action === 'reject' ? 'REJECTED' : 'CLOSED', statusReason: b.reason } });
        await notifyUsers(tx, [p.encounter.providerId], { title: `Pharmacy ${b.action === 'reject' ? 'rejected a prescription' : 'closed a prescription early'}: ${p.medication.genericName}`, body: b.reason, link: `/consultations/${p.encounterId}` });
      }
      else {
        const left = p.quantity - p.quantityDispensed, quantity = b.quantity ?? left;
        if (quantity > left) throw new HttpError(400, `Only ${left} left to dispense on this prescription.`);
        const { count } = await tx.medication.updateMany({ where: { id: p.medicationId, stockOnHand: { gte: quantity } }, data: { stockOnHand: { decrement: quantity } } });
        if (!count) throw new HttpError(409, `Not enough stock of ${p.medication.genericName}: ${quantity} needed, ${p.medication.stockOnHand} on hand.`);
        await tx.stockMovement.create({ data: { medicationId: p.medicationId, delta: -quantity, reason: 'Dispensed', prescriptionId: id, userId: user.id } });
        await tx.prescription.update({ where: { id }, data: { status: quantity === left ? 'DISPENSED' : 'PARTIALLY_DISPENSED', quantityDispensed: { increment: quantity }, dispensedAt: new Date(), dispensedById: user.id } });
        const d = await tx.dispense.create({ data: { prescriptionId: id, quantity, dispensedById: user.id } });
        const before = p.medication.stockOnHand, limit = p.medication.reorderLevel;
        if (before > limit && before - quantity <= limit) await notifyPermission(tx, 'inventory.write', { title: `Low stock: ${p.medication.genericName} ${p.medication.strength ?? ''}`.trim(), link: '/pharmacy' });
        await tx.charge.create({ data: { patientId: p.encounter.patientId, description: [p.medication.genericName, p.medication.strength].filter(Boolean).join(' '), quantity, unitPrice: p.medication.unitPrice, source: `dispense:${d.id}` } });
      }
    }
    await log(`prescription.${b.action}`, 'Prescription', id, { patientId: p.encounter.patientId }, tx);
  });
});
