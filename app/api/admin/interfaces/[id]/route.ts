import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';

export const PATCH = route('admin.manage', async ({ id, body, log }) => {
  const data = await body(z.object({ active: z.boolean() }));
  await db.$transaction(async tx => { await tx.apiClient.update({ where: { id }, data }); await log('interface.update', 'ApiClient', id, data, tx); });
});
