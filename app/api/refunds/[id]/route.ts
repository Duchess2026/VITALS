import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { found, HttpError, lockRow, optText, route } from '@/lib/api';
import { db } from '@/lib/db';
import { notifyUsers } from '@/lib/notify';

export const PATCH = route('refund.approve', async ({ id, user, body, log }) => {
  const b = await body(z.object({ decision: z.enum(['APPROVED', 'REJECTED']), note: optText(300) }).refine(x => x.decision === 'APPROVED' || x.note, 'Enter the reason for rejecting.'));
  await db.$transaction(async tx => {
    await lockRow(tx, 'Refund', id);
    const r = found(await tx.refund.findUnique({ where: { id }, include: { payment: true } }), 'Refund');
    if (r.status !== 'REQUESTED') throw new HttpError(409, 'This refund was already decided.');
    if (r.requestedById === user.id) throw new HttpError(403, 'Someone else must decide a refund you requested.');
    await tx.refund.update({ where: { id }, data: { status: b.decision, decisionNote: b.note, decidedById: user.id, decidedAt: new Date() } });
    if (b.decision === 'APPROVED') {
      await lockRow(tx, 'Invoice', r.payment.invoiceId);
      const inv = await tx.invoice.findUniqueOrThrow({ where: { id: r.payment.invoiceId }, include: { payments: { include: { refunds: { where: { status: 'APPROVED' } } } } } });
      const zero = new Prisma.Decimal(0), paid = inv.payments.reduce((s, p) => s.add(p.amount), zero), back = inv.payments.flatMap(p => p.refunds).reduce((s, x) => s.add(x.amount), zero);
      if (inv.status === 'PAID' && back.eq(paid)) await tx.invoice.update({ where: { id: inv.id }, data: { status: 'REFUNDED' } });
    }
    await notifyUsers(tx, [r.requestedById], { title: `Refund ${b.decision.toLowerCase()}`, body: b.note ?? undefined, link: `/billing/${r.payment.invoiceId}` });
    await log(`refund.${b.decision.toLowerCase()}`, 'Refund', id, { amount: r.amount.toString() }, tx);
  });
});
