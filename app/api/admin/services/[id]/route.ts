import { serviceInput } from '@/lib/admin';
import { route } from '@/lib/api';
import { db } from '@/lib/db';

export const PATCH = route('admin.manage', async ({ id, body, log }) => {
  const data = await body(serviceInput);
  await db.$transaction(async tx => {
    await tx.service.update({ where: { id }, data });
    await log('service.update', 'Service', id, undefined, tx);
  });
});
