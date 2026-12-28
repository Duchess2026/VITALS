import { departmentInput } from '@/lib/admin';
import { route } from '@/lib/api';
import { db } from '@/lib/db';

export const PATCH = route('admin.manage', async ({ id, body, log }) => {
  const data = await body(departmentInput);
  await db.$transaction(async tx => {
    await tx.department.update({ where: { id }, data });
    await log('department.update', 'Department', id, undefined, tx);
  });
});
