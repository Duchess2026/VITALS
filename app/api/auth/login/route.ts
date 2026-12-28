import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { audit, errorResponse, HttpError, parseBody } from '@/lib/api';
import { createSession, destroySession } from '@/lib/auth';
import { db } from '@/lib/db';
import { hashPassword, verifyPassword } from '@/lib/password.mjs';

const MAX_FAILURES = 5, LOCK_MS = 15 * 60_000;
let dummy: Promise<string> | undefined;

export async function POST(req: NextRequest) {
  try {
    const origin = req.headers.get('origin');
    if (origin && new URL(origin).host !== req.headers.get('host')) throw new HttpError(403, 'Cross-site request blocked.');
    const { email, password } = await parseBody(req, z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().max(200) }));
    const user = await db.user.findUnique({ where: { email } });
    // Unknown accounts cost the same time as known ones, so timing does not reveal which emails exist.
    const ok = await verifyPassword(password, user?.passwordHash ?? await (dummy ??= hashPassword('unused')));
    const locked = !!user?.lockedUntil && user.lockedUntil > new Date();
    if (!user || !ok || locked || user.status !== 'ACTIVE') {
      if (user && !ok && !locked) {
        const { failedLogins } = await db.user.update({ where: { id: user.id }, data: { failedLogins: { increment: 1 } } });
        if (failedLogins >= MAX_FAILURES) await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MS) } });
      }
      await audit(req, user?.id ?? null, 'auth.login', 'User', user?.id, user ? undefined : { email }, locked ? 'LOCKED' : 'FAILED');
      throw new HttpError(401, 'Email or password is incorrect, or the account is locked. After 5 failed attempts, wait 15 minutes.');
    }
    await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
    await destroySession();
    await createSession(user.id);
    await audit(req, user.id, 'auth.login', 'User', user.id);
    return NextResponse.json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
