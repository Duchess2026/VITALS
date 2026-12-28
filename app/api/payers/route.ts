import { z } from 'zod';
import { route, text } from '@/lib/api';
import { db } from '@/lib/db';

export const GET = route('claim.write', async () => ({ payers: await db.payer.findMany({ orderBy: { name: 'asc' } }) }));
export const POST = route('claim.write', async ({ body, log }) => {
  const data = await body(z.object({ name: text(120), type: z.enum(['PHILHEALTH', 'HMO', 'INSURANCE']) }));
  await db.$transaction(async tx => { const p = await tx.payer.create({ data }); await log('payer.create', 'Payer', p.id, undefined, tx); });
});
