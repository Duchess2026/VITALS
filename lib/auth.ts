import { createHmac, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { db } from './db';

const COOKIE = 'vitals_session';
const MAX_AGE_MS = 12 * 3600_000;
const IDLE_MS = 60 * 60_000;

export function hash(token: string) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error('AUTH_SECRET must be set to at least 32 characters. Run `npm run setup`.');
  return createHmac('sha256', secret).update(token).digest('hex');
}

export type SessionUser = {
  id: string; email: string; fullName: string; role: string; departmentId: string | null;
  department: string | null; mustChangePassword: boolean; permissions: string[]; sessionId: string;
};

export async function createSession(userId: string) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + MAX_AGE_MS);
  await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await db.session.create({ data: { userId, tokenHash: hash(token), expiresAt } });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', path: '/', expires: expiresAt,
    secure: !!process.env.APP_BASE_URL?.startsWith('https://'),
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hash(token) } });
  jar.delete(COOKIE);
}

/** Reads the account and permissions from the database each time, so changes apply immediately. */
export async function currentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const s = await db.session.findUnique({
    where: { tokenHash: hash(token) },
    include: { user: { include: { department: true, role: { include: { permissions: { include: { permission: true } } } } } } },
  });
  const now = Date.now();
  if (!s || s.user.status !== 'ACTIVE' || s.expiresAt.getTime() < now || s.lastSeenAt.getTime() < now - IDLE_MS) return null;
  if (s.lastSeenAt.getTime() < now - 60_000) await db.session.updateMany({ where: { id: s.id }, data: { lastSeenAt: new Date() } });
  const u = s.user;
  return {
    id: u.id, email: u.email, fullName: u.fullName, role: u.role.name, departmentId: u.departmentId,
    department: u.department?.name ?? null, mustChangePassword: u.mustChangePassword,
    permissions: u.role.permissions.map(p => p.permission.key), sessionId: s.id,
  };
}
