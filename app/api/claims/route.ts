import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { found, HttpError, lockRow, money, nextNumber, optText, patientBrief, route, text } from '@/lib/api';
import { db } from '@/lib/db';
import { today } from '@/lib/time';

export const GET = route('claim.write', async ({ query }) => ({ claims: await db.claim.findMany({
  where: query.get('view') === 'all' ? {} : { status: { in: ['DRAFT', 'SUBMITTED', 'APPROVED', 'DENIED'] } }, orderBy: { updatedAt: 'desc' }, take: 200,
  include: { events: { orderBy: { createdAt: 'asc' } }, coverage: { include: { payer: true } }, invoice: { select: { id: true, invoiceNo: true, total: true, patient: { select: patientBrief } } } } }) }));

export const POST = route('claim.write', async ({ user, body, log }) => {
  const b = await body(z.object({ invoiceId: text(40), coverageId: text(40), amountClaimed: money.refine(n => n > 0, 'must be more than zero'), diagnosisCodes: optText(200), caseRateCode: optText(50) }));
  return db.$transaction(async tx => {
    await lockRow(tx, 'Invoice', b.invoiceId);
    const inv = found(await tx.invoice.findUnique({ where: { id: b.invoiceId }, include: { payments: true, claims: { where: { status: { in: ['DRAFT', 'SUBMITTED', 'APPROVED'] } } } } }), 'Invoice');
    if (inv.status !== 'UNPAID' && inv.status !== 'PARTIALLY_PAID') throw new HttpError(409, 'This invoice has nothing left to claim.');
    const cov = found(await tx.coverage.findFirst({ where: { id: b.coverageId, patientId: inv.patientId, active: true } }), 'Coverage for this patient');
    if (cov.validUntil && cov.validUntil.toISOString().slice(0, 10) < new Date(inv.issuedAt.getTime() + 8 * 3600_000).toISOString().slice(0, 10)) throw new HttpError(409, 'This coverage had expired when the invoice was issued.');
    const open = inv.claims.reduce((s, c) => s.sub(c.amountApproved ?? c.amountClaimed), inv.payments.reduce((s, p) => s.sub(p.amount), inv.total));
    if (open.lt(b.amountClaimed)) throw new HttpError(409, `At most ${open.toFixed(2)} of this invoice is unpaid and unclaimed.`);
    const year = today().slice(0, 4), claimNo = `CLM-${year}-${String(await nextNumber(tx, `claim-${year}`)).padStart(6, '0')}`;
    const c = await tx.claim.create({ data: { ...b, amountClaimed: new Prisma.Decimal(b.amountClaimed), claimNo, events: { create: { status: 'DRAFT', userName: user.fullName } } } });
    await log('claim.create', 'Claim', c.id, { invoiceId: b.invoiceId, amount: b.amountClaimed }, tx);
    return { id: c.id, claimNo };
  });
});
