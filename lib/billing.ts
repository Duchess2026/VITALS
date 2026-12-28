import { Prisma } from '@prisma/client';
import { found, HttpError, lockRow, type Tx } from './api';

/** Refunds return money that was paid; they do not reopen the balance. */
export async function receivePayment(tx: Tx, invoiceId: string, b: { amount: number | Prisma.Decimal; method: string; referenceNo: string | null }, userId: string) {
  await lockRow(tx, 'Invoice', invoiceId);
  const inv = found(await tx.invoice.findUnique({ where: { id: invoiceId }, include: { payments: true } }), 'Invoice');
  if (inv.status === 'VOID') throw new HttpError(409, 'This invoice is void.');
  const amount = new Prisma.Decimal(b.amount), balance = inv.payments.reduce((s, p) => s.sub(p.amount), inv.total);
  if (balance.lt(amount)) throw new HttpError(409, `The payment is more than the balance of ${balance.toFixed(2)}.`);
  const p = await tx.payment.create({ data: { invoiceId, amount, method: b.method, referenceNo: b.referenceNo, receivedById: userId } });
  await tx.invoice.update({ where: { id: invoiceId }, data: { status: balance.eq(amount) ? 'PAID' : 'PARTIALLY_PAID' } });
  return p;
}
