import { z } from 'zod';
import { optText, password, route, text } from '@/lib/api';
import { db } from '@/lib/db';
import { hashPassword } from '@/lib/password.mjs';

export const POST = route('admin.manage', async ({ body, log }) => {
  const { password: pw, ...data } = await body(z.object({ fullName: text(120), email: z.string().trim().toLowerCase().email().max(200), roleId: text(40), departmentId: optText(40), password }));
  const passwordHash = await hashPassword(pw);
  await db.$transaction(async tx => {
    const u = await tx.user.create({ data: { ...data, passwordHash, mustChangePassword: true } });
    await log('user.create', 'User', u.id, { roleId: data.roleId }, tx);
  });
});
