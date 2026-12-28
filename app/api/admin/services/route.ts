import { serviceInput } from '@/lib/admin';
import { route } from '@/lib/api';
import { db } from '@/lib/db';

export const POST = route('admin.manage', async ({ body, log }) => {
  const data = await body(serviceInput);
  await db.$transaction(async tx => {
    const r = await tx.service.create({ data });
    await log('service.create', 'Service', r.id, undefined, tx);
  });
});
