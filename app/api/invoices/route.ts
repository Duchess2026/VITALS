import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { HttpError, money, nextNumber, optText, patientBrief, route, text } from '@/lib/api';
import { db } from '@/lib/db';
import { today } from '@/lib/time';

export const GET = route('billing.write', async ({ query }) => {
  const q = (query.get('q') || '').trim(), like = { contains: q, mode: 'insensitive' as const };
  return { invoices: await db.invoice.findMany({
    where: { ...(query.get('view') === 'all' ? {} : { status: { in: ['UNPAID', 'PARTIALLY_PAID'] } }), ...(q ? { OR: [{ invoiceNo: like }, { patient: { OR: [{ lastName: like }, { firstName: like }, { patientNo: like }] } }] } : {}) },
    orderBy: { issuedAt: 'desc' }, take: 100, include: { patient: { select: patientBrief }, payments: { select: { amount: true } }, claims: { where: { status: { in: ['DRAFT', 'SUBMITTED', 'APPROVED'] } }, select: { id: true } } },
  }) };
});

export const POST = route('billing.write', async ({ body, log }) => {
  const b = await body(z.object({ patientId: text(40), chargeIds: z.array(z.string()).min(1, 'Select at least one charge.').max(200), discount: money.default(0), discountReason: optText(200) })
    .refine(x => !x.discount || x.discountReason, 'Enter the reason for the discount.'));
  return db.$transaction(async tx => {
    const ids = [...new Set(b.chargeIds)];
    const charges = await tx.charge.findMany({ where: { id: { in: ids }, patientId: b.patientId, invoiceId: null } });
    if (charges.length !== ids.length) throw new HttpError(409, 'Some of these charges were already invoiced. Refresh and try again.');
    const items = charges.map(c => ({ description: c.description, quantity: c.quantity, unitPrice: c.unitPrice, amount: c.unitPrice.mul(c.quantity) }));
    const subtotal = items.reduce((s, i) => s.add(i.amount), new Prisma.Decimal(0)), total = subtotal.sub(b.discount);
    if (total.isNegative()) throw new HttpError(400, 'The discount is larger than the subtotal.');
    const year = today().slice(0, 4), n = await nextNumber(tx, `invoice-${year}`);
    const inv = await tx.invoice.create({ data: { patientId: b.patientId, invoiceNo: `INV-${year}-${String(n).padStart(6, '0')}`, subtotal, discount: b.discount, discountReason: b.discount ? b.discountReason : null, total, status: total.isZero() ? 'PAID' : 'UNPAID', items: { create: items } } });
    const { count } = await tx.charge.updateMany({ where: { id: { in: ids }, invoiceId: null }, data: { invoiceId: inv.id } });
    if (count !== ids.length) throw new HttpError(409, 'Some of these charges were just invoiced by someone else.');
    await log('invoice.create', 'Invoice', inv.id, { patientId: b.patientId, total: total.toString() }, tx);
    return { id: inv.id, invoiceNo: inv.invoiceNo };
  });
});
