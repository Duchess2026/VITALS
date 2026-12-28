import { departmentInput } from '@/lib/admin';
import { route } from '@/lib/api';
import { db } from '@/lib/db';

export const POST = route('admin.manage', async ({ body, log }) => {
  const data = await body(departmentInput);
  await db.$transaction(async tx => {
    const r = await tx.department.create({ data });
    await log('department.create', 'Department', r.id, undefined, tx);
  });
});
