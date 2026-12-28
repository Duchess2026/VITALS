import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertSameOrigin, audit, errorResponse, HttpError, parseBody, password } from '@/lib/api';
import { hash } from '@/lib/auth';
import { db } from '@/lib/db';
import { hashPassword, verifyPassword } from '@/lib/password.mjs';
import { createPortalSession, destroyPortalSession } from '@/lib/portal';

const MAX_FAILURES = 5, LOCK_MS = 15 * 60_000;
let dummy: Promise<string> | undefined;

async function failed(id: string) {
  const { failedLogins } = await db.portalAccount.update({ where: { id }, data: { failedLogins: { increment: 1 } } });
  if (failedLogins >= MAX_FAILURES) await db.portalAccount.update({ where: { id }, data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MS) } });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  try {
    assertSameOrigin(req);
    const { action } = await ctx.params, now = new Date();
    if (action === 'logout') { await destroyPortalSession(); return NextResponse.json({ ok: true }); }
    if (action === 'login') {
      const b = await parseBody(req, z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().max(200) }));
      const a = await db.portalAccount.findUnique({ where: { email: b.email } });
      const ok = await verifyPassword(b.password, a?.passwordHash ?? await (dummy ??= hashPassword('unused'))) && !!a?.passwordHash, locked = !!a?.lockedUntil && a.lockedUntil > now;
      if (!a || !ok || locked || !a.active) {
        if (a && !ok && !locked) await failed(a.id);
        await audit(req, null, 'portal.login', 'PortalAccount', a?.id, undefined, locked ? 'LOCKED' : 'FAILED', db, { portalAccountId: a?.id });
        throw new HttpError(401, 'Email or password is incorrect, or the account is locked. After 5 failed attempts, wait 15 minutes.');
      }
      await db.portalAccount.update({ where: { id: a.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: now } });
      await destroyPortalSession(); await createPortalSession(a.id);
      await audit(req, null, 'portal.login', 'PortalAccount', a.id, undefined, 'SUCCESS', db, { portalAccountId: a.id });
      return NextResponse.json({ ok: true });
    }
    if (action === 'activate') {
      const b = await parseBody(req, z.object({ patientNo: z.string().trim().toUpperCase().max(40), code: z.string().trim().toUpperCase().max(40), email: z.string().trim().toLowerCase().email().max(200), password }));
      const a = await db.portalAccount.findFirst({ where: { patient: { patientNo: b.patientNo } } }), locked = !!a?.lockedUntil && a.lockedUntil > now;
      const ok = !!a?.activationHash && !!a.activationExpires && a.activationExpires > now && a.active && !locked && a.activationHash === hash(`activate:${a.patientId}:${b.code}`);
      if (!ok) {
        if (a && !locked) await failed(a.id);
        await audit(req, null, 'portal.activate', 'PortalAccount', a?.id, undefined, 'FAILED', db, { portalAccountId: a?.id });
        throw new HttpError(400, 'The patient number or code is incorrect or has expired. Ask the front desk for a new code.');
      }
      if (await db.portalAccount.findFirst({ where: { email: b.email, id: { not: a!.id } } })) throw new HttpError(409, 'This email cannot be used. Choose another one.');
      const passwordHash = await hashPassword(b.password);
      // The code is part of the condition, so it works only once.
      const { count } = await db.portalAccount.updateMany({ where: { id: a!.id, activationHash: a!.activationHash }, data: { email: b.email, passwordHash, activationHash: null, activationExpires: null, failedLogins: 0, lastLoginAt: now } });
      if (!count) throw new HttpError(409, 'This code was already used.');
      await createPortalSession(a!.id);
      await audit(req, null, 'portal.activate', 'PortalAccount', a!.id, undefined, 'SUCCESS', db, { portalAccountId: a!.id });
      return NextResponse.json({ ok: true });
    }
    throw new HttpError(404, 'Not found.');
  } catch (e) { return errorResponse(e); }
}
