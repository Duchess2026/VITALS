import { z } from 'zod';
import { HttpError, password, route } from '@/lib/api';
import { db } from '@/lib/db';
import { hashPassword, verifyPassword } from '@/lib/password.mjs';

export const POST = route(null, async ({ user, body, log }) => {
  const b = await body(z.object({ current: z.string().max(200), next: password }));
  const u = await db.user.findUniqueOrThrow({ where: { id: user.id } });
  if (!await verifyPassword(b.current, u.passwordHash)) throw new HttpError(400, 'Current password is incorrect.');
  if (b.current === b.next) throw new HttpError(400, 'Choose a password different from the current one.');
  const passwordHash = await hashPassword(b.next);
  await db.$transaction([
    db.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: false } }),
    db.session.deleteMany({ where: { userId: user.id, id: { not: user.sessionId } } }),
  ]);
  await log('auth.password_change', 'User', user.id);
}, { allowPasswordChange: true });
