import { z } from 'zod';
import { HttpError, optText, password, route, text } from '@/lib/api';
import { db } from '@/lib/db';
import { hashPassword } from '@/lib/password.mjs';

export const PATCH = route('admin.manage', async ({ id, user, body, log }) => {
  const { password: pw, ...data } = await body(z.object({ fullName: text(120), roleId: text(40), departmentId: optText(40), status: z.enum(['ACTIVE', 'DISABLED']), password: password.nullish().or(z.literal('').transform(() => null)) }));
  if (id === user.id) {
    const me = await db.user.findUniqueOrThrow({ where: { id } });
    if (data.status !== 'ACTIVE' || data.roleId !== me.roleId) throw new HttpError(400, 'You cannot disable your own account or change your own role.');
    if (pw) throw new HttpError(400, 'Change your own password from the account page.');
  }
  const reset = pw ? { passwordHash: await hashPassword(pw), mustChangePassword: true, failedLogins: 0, lockedUntil: null } : {};
  await db.$transaction(async tx => {
    await tx.user.update({ where: { id }, data: { ...data, ...reset } });
    if (pw || data.status === 'DISABLED') await tx.session.deleteMany({ where: { userId: id } });
    await log('user.update', 'User', id, { status: data.status, roleId: data.roleId, passwordReset: !!pw }, tx);
  });
});
