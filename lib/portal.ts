import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { assertSameOrigin, audit, errorResponse, HttpError, parseBody, type Tx } from './api';
import { hash } from './auth';
import { db } from './db';

const COOKIE = 'vitals_portal', MAX_AGE_MS = 2 * 3600_000, IDLE_MS = 20 * 60_000;

export async function createPortalSession(accountId: string) {
  const token = randomBytes(32).toString('base64url'), expiresAt = new Date(Date.now() + MAX_AGE_MS);
  await db.portalSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await db.portalSession.create({ data: { accountId, expiresAt, tokenHash: hash('portal:' + token) } });
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'lax', path: '/', expires: expiresAt, secure: !!process.env.APP_BASE_URL?.startsWith('https://') });
}
export async function destroyPortalSession() {
  const jar = await cookies(), token = jar.get(COOKIE)?.value;
  if (token) await db.portalSession.deleteMany({ where: { tokenHash: hash('portal:' + token) } });
  jar.delete(COOKIE);
}
export async function currentPatient() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const s = await db.portalSession.findUnique({ where: { tokenHash: hash('portal:' + token) }, include: { account: true } }), now = Date.now();
  if (!s || !s.account.active || s.expiresAt.getTime() < now || s.lastSeenAt.getTime() < now - IDLE_MS) return null;
  if (s.lastSeenAt.getTime() < now - 60_000) await db.portalSession.updateMany({ where: { id: s.id }, data: { lastSeenAt: new Date() } });
  return { accountId: s.accountId, patientId: s.account.patientId };
}

type Ctx = { req: NextRequest; id: string; patientId: string; accountId: string; query: URLSearchParams; body: <S extends z.ZodTypeAny>(s: S) => Promise<z.output<S>>;
  log: (action: string, type: string, id?: string | null, metadata?: Prisma.InputJsonObject, tx?: Tx) => Promise<void> };

/** Every portal handler receives the signed-in patient's ID from the session, never from the request. */
export function portalRoute(fn: (c: Ctx) => Promise<unknown>) {
  return async (req: NextRequest, ctx: { params: Promise<any> }) => {
    try {
      assertSameOrigin(req);
      const me = await currentPatient();
      if (!me) throw new HttpError(401, 'Please sign in.');
      const out = await fn({ req, ...me, id: (await ctx.params)?.id, query: req.nextUrl.searchParams, body: s => parseBody(req, s),
        log: (action, type, id, metadata, tx) => audit(req, null, action, type, id, metadata, 'SUCCESS', tx, { portalAccountId: me.accountId }) });
      return NextResponse.json(out ?? { ok: true });
    } catch (e) { return errorResponse(e); }
  };
}
