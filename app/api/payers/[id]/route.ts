import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';

export const PATCH = route('claim.write', async ({ id, body, log }) => {
  const data = await body(z.object({ active: z.boolean() }));
  await db.$transaction(async tx => { await tx.payer.update({ where: { id }, data }); await log('payer.update', 'Payer', id, data, tx); });
});
