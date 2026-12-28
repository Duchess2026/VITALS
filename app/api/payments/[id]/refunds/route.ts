import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { found, HttpError, lockRow, money, route, text } from '@/lib/api';
import { db } from '@/lib/db';
import { notifyPermission } from '@/lib/notify';

export const POST = route('billing.write', async ({ id, user, body, log }) => {
  const b = await body(z.object({ amount: money.refine(n => n > 0, 'must be more than zero'), reason: text(300) }));
  await db.$transaction(async tx => {
    const { invoiceId } = found(await tx.payment.findUnique({ where: { id } }), 'Payment');
    await lockRow(tx, 'Invoice', invoiceId);
    const p = await tx.payment.findUniqueOrThrow({ where: { id }, include: { refunds: { where: { status: { not: 'REJECTED' } } } } });
    const left = p.refunds.reduce((s, r) => s.sub(r.amount), p.amount);
    if (left.lt(b.amount)) throw new HttpError(409, `At most ${left.toFixed(2)} of this payment can still be refunded.`);
    const r = await tx.refund.create({ data: { paymentId: id, amount: new Prisma.Decimal(b.amount), reason: b.reason, requestedById: user.id } });
    await notifyPermission(tx, 'refund.approve', { title: 'A refund needs your decision', link: '/refunds' }, user.id);
    await log('refund.request', 'Refund', r.id, { paymentId: id, amount: b.amount }, tx);
  });
});
