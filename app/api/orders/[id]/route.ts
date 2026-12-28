import { z } from 'zod';
import { found, HttpError, lockRow, nextNumber, route, text } from '@/lib/api';
import { db } from '@/lib/db';
import { notifyPatient, notifyUsers } from '@/lib/notify';
import { today } from '@/lib/time';

const input = z.discriminatedUnion('action', [
  z.object({ action: z.literal('collect') }),
  z.object({ action: z.literal('result'), result: text(10000), interpretation: z.enum(['NORMAL', 'ABNORMAL', 'CRITICAL']) }),
  z.object({ action: z.literal('verify'), interpretation: z.enum(['NORMAL', 'ABNORMAL', 'CRITICAL']).optional() }),
  z.object({ action: z.literal('return'), reason: text(300) }),
  z.object({ action: z.literal('cancel') }),
  z.object({ action: z.literal('share') }),
]);

export const PATCH = route(['lab.work', 'imaging.work', 'encounter.write'], async ({ id, user, can, body, log }) => {
  const b = await body(input);
  await db.$transaction(async tx => {
    await lockRow(tx, 'ClinicalOrder', id);
    const o = found(await tx.clinicalOrder.findUnique({ where: { id }, include: { service: true, encounter: true, results: { orderBy: { performedAt: 'desc' }, take: 1 } } }), 'Order');
    const need = (status: string) => { if (o.status !== status) throw new HttpError(409, 'This order has moved on. Refresh and try again.'); };
    if (b.action === 'cancel') {
      if (o.signedById !== user.id) throw new HttpError(403, 'Only the ordering physician can cancel this order.');
      need('ORDERED');
      await tx.clinicalOrder.update({ where: { id }, data: { status: 'CANCELLED' } });
    } else if (b.action === 'share') {
      // Results reach the patient portal only when the ordering physician decides so.
      if (o.signedById !== user.id) throw new HttpError(403, 'Only the ordering physician can share this result.');
      need('VERIFIED');
      if (o.results[0].releasedToPatientAt) throw new HttpError(409, 'This result is already shared.');
      await tx.diagnosticResult.update({ where: { id: o.results[0].id }, data: { releasedToPatientAt: new Date() } });
      await notifyPatient(tx, o.encounter.patientId, { title: 'A new test result is available', link: '/portal' });
    } else {
      if (!can(o.type === 'LABORATORY' ? 'lab.work' : 'imaging.work')) throw new HttpError(403, 'Your role does not allow this action.');
      if (b.action === 'collect') {
        need('ORDERED');
        await tx.clinicalOrder.update({ where: { id }, data: { status: 'COLLECTED', accessionNo: `A${today().replace(/-/g, '')}${String(await nextNumber(tx, `accession-${today()}`)).padStart(4, '0')}` } });
        await tx.charge.create({ data: { patientId: o.encounter.patientId, description: o.description, unitPrice: o.service.price, source: `order:${id}` } });
      } else if (b.action === 'result') {
        need('COLLECTED');
        await tx.diagnosticResult.create({ data: { orderId: id, result: b.result, interpretation: b.interpretation, enteredById: user.id } });
        await tx.clinicalOrder.update({ where: { id }, data: { status: 'RESULTED' } });
      } else {
        need('RESULTED');
        if (b.action === 'verify') {
          if (o.results[0].enteredById === user.id) throw new HttpError(403, 'A result must be verified by someone other than the person who entered it.');
          const interpretation = b.interpretation ?? o.results[0].interpretation;
          if (interpretation === 'UNSPECIFIED') throw new HttpError(400, 'The analyser sent no interpretation. Choose one before verifying.');
          await notifyUsers(tx, [o.signedById], { title: `${interpretation === 'CRITICAL' ? 'CRITICAL result' : 'Result ready'}: ${o.description}`, link: `/consultations/${o.encounterId}` });
          await tx.diagnosticResult.update({ where: { id: o.results[0].id }, data: { verifiedAt: new Date(), verifiedById: user.id, interpretation } });
          await tx.clinicalOrder.update({ where: { id }, data: { status: 'VERIFIED' } });
        } else {
          await tx.diagnosticResult.update({ where: { id: o.results[0].id }, data: { returnReason: b.reason } });
          await tx.clinicalOrder.update({ where: { id }, data: { status: 'COLLECTED' } });
        }
      }
    }
    await log(`order.${b.action}`, 'ClinicalOrder', id, { patientId: o.encounter.patientId }, tx);
  });
});
