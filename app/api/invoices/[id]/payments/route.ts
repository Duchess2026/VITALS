import { z } from 'zod';
import { money, optText, route } from '@/lib/api';
import { receivePayment } from '@/lib/billing';
import { db } from '@/lib/db';

export const POST = route('billing.write', async ({ id, user, body, log }) => {
  const b = await body(z.object({ amount: money.refine(n => n > 0, 'must be more than zero'), method: z.enum(['Cash', 'Card', 'GCash', 'Maya', 'Bank transfer', 'Check', 'HMO', 'PhilHealth']), referenceNo: optText(100) })
    .refine(x => x.method === 'Cash' || x.referenceNo, 'Enter the payment reference number.'));
  await db.$transaction(async tx => {
    const p = await receivePayment(tx, id, b, user.id);
    await log('payment.create', 'Payment', p.id, { invoiceId: id, amount: b.amount, method: b.method }, tx);
  });
});
