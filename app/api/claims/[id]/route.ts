import type { ClaimStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { found, HttpError, lockRow, money, optText, route, text } from '@/lib/api';
import { receivePayment } from '@/lib/billing';
import { db } from '@/lib/db';

const input = z.discriminatedUnion('action', [
  z.object({ action: z.literal('submit'), referenceNo: optText(100) }),
  z.object({ action: z.literal('approve'), amountApproved: money.refine(n => n > 0, 'must be more than zero'), referenceNo: optText(100) }),
  z.object({ action: z.literal('deny'), note: text(500) }),
  z.object({ action: z.literal('reopen'), note: text(500) }),
  z.object({ action: z.literal('pay'), referenceNo: text(100) }),
  z.object({ action: z.literal('cancel'), note: text(500) }),
]);
const FROM: Record<z.infer<typeof input>['action'], [ClaimStatus[], ClaimStatus]> = {
  submit: [['DRAFT'], 'SUBMITTED'], approve: [['SUBMITTED'], 'APPROVED'], deny: [['SUBMITTED'], 'DENIED'], reopen: [['DENIED'], 'DRAFT'], pay: [['APPROVED'], 'PAID'], cancel: [['DRAFT', 'SUBMITTED', 'APPROVED'], 'CANCELLED'],
};
const METHOD = { PHILHEALTH: 'PhilHealth', HMO: 'HMO', INSURANCE: 'Insurance' } as const;

export const PATCH = route('claim.write', async ({ id, user, body, log }) => {
  const b = await body(input);
  await db.$transaction(async tx => {
    const { invoiceId } = found(await tx.claim.findUnique({ where: { id } }), 'Claim');
    await lockRow(tx, 'Invoice', invoiceId);
    const c = await tx.claim.findUniqueOrThrow({ where: { id }, include: { coverage: { include: { payer: true } }, invoice: { include: { payments: true, claims: { where: { id: { not: id }, status: { in: ['DRAFT', 'SUBMITTED', 'APPROVED'] } } } } } } });
    const [from, status] = FROM[b.action];
    if (!from.includes(c.status)) throw new HttpError(409, 'This claim has moved on. Refresh and try again.');
    const data: Prisma.ClaimUpdateInput = { status };
    if ('referenceNo' in b && b.referenceNo && b.action !== 'pay') data.referenceNo = b.referenceNo;
    if (b.action === 'approve') {
      if (c.amountClaimed.lt(b.amountApproved)) throw new HttpError(400, 'The approved amount is more than the claim.');
      data.amountApproved = b.amountApproved;
    }
    if (b.action === 'reopen') {
      const open = c.invoice.claims.reduce((s, x) => s.sub(x.amountApproved ?? x.amountClaimed), c.invoice.payments.reduce((s, p) => s.sub(p.amount), c.invoice.total));
      if (c.invoice.status === 'VOID' || open.lt(c.amountClaimed)) throw new HttpError(409, 'The invoice no longer has this much left to claim. Create a new claim instead.');
    }
    if (b.action === 'pay') await receivePayment(tx, invoiceId, { amount: c.amountApproved!, method: METHOD[c.coverage.payer.type], referenceNo: b.referenceNo }, user.id);
    await tx.claim.update({ where: { id }, data: { ...data, events: { create: { status, userName: user.fullName, note: 'note' in b ? b.note : 'referenceNo' in b ? b.referenceNo : null } } } });
    await log(`claim.${b.action}`, 'Claim', id, { invoiceId }, tx);
  });
});
