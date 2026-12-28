import { z } from 'zod';
import { found, HttpError, route, text } from '@/lib/api';
import { db } from '@/lib/db';

/** Voids an unpaid invoice and releases its charges so they can be invoiced correctly. */
export const POST = route('billing.write', async ({ id, body, log }) => {
  const { reason } = await body(z.object({ reason: text(300) }));
  await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${id} FOR UPDATE`;
    const inv = found(await tx.invoice.findUnique({ where: { id }, include: { _count: { select: { payments: true, claims: { where: { status: { in: ['DRAFT', 'SUBMITTED', 'APPROVED'] } } } } } } }), 'Invoice');
    if (inv.status === 'VOID') throw new HttpError(409, 'This invoice is already void.');
    if (inv._count.payments) throw new HttpError(409, 'An invoice with payments cannot be voided.');
    if (inv._count.claims) throw new HttpError(409, 'Cancel the open claims on this invoice first.');
    await tx.charge.updateMany({ where: { invoiceId: id }, data: { invoiceId: null } });
    await tx.invoice.update({ where: { id }, data: { status: 'VOID', voidReason: reason } });
    await log('invoice.void', 'Invoice', id, { reason }, tx);
  });
});
