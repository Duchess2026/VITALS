import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { z, ZodError } from 'zod';
import { currentUser, type SessionUser } from './auth';
import { db } from './db';

export class HttpError extends Error {
  constructor(public status: number, message: string, public data: Record<string, unknown> = {}) { super(message); }
}
export type Tx = Prisma.TransactionClient;

export async function audit(req: NextRequest, actorId: string | null, action: string, resourceType: string,
  resourceId?: string | null, metadata?: Prisma.InputJsonObject, outcome = 'SUCCESS', client: Tx = db, via: { portalAccountId?: string; apiClientName?: string } = {}) {
  await client.auditLog.create({ data: {
    actorId, action, resourceType, resourceId, outcome, metadata, ...via,
    ipAddress: req.headers.get('x-forwarded-for')?.split(',')[0].trim() || null,
    userAgent: req.headers.get('user-agent')?.slice(0, 300) || null,
  } });
}

export function assertSameOrigin(req: NextRequest) {
  if (['GET', 'HEAD'].includes(req.method)) return;
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) throw new HttpError(403, 'Cross-site request blocked.');
}

export async function parseBody<S extends z.ZodTypeAny>(req: NextRequest, schema: S): Promise<z.output<S>> {
  let json: unknown;
  try { json = await req.json(); } catch { throw new HttpError(400, 'The request was not valid JSON.'); }
  return schema.parse(json);
}

export function errorResponse(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message, ...e.data }, { status: e.status });
  if (e instanceof ZodError) {
    const i = e.issues[0];
    return NextResponse.json({ error: i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message }, { status: 400 });
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === 'P2002') return NextResponse.json({ error: 'A record with the same unique value already exists.' }, { status: 409 });
    if (e.code === 'P2025') return NextResponse.json({ error: 'Record not found.' }, { status: 404 });
    if (e.code === 'P2003') return NextResponse.json({ error: 'A linked record does not exist.' }, { status: 400 });
  }
  console.error(e);
  return NextResponse.json({ error: 'Something went wrong on the server. Please try again.' }, { status: 500 });
}

type Ctx = {
  req: NextRequest; user: SessionUser; id: string; query: URLSearchParams;
  can: (p: string) => boolean;
  body: <S extends z.ZodTypeAny>(schema: S) => Promise<z.output<S>>;
  /** Pass the transaction so the change and its audit entry commit together. */
  log: (action: string, type: string, id?: string | null, metadata?: Prisma.InputJsonObject, tx?: Tx) => Promise<void>;
};

/** Wraps a handler with authentication, permission checks, CSRF protection and error handling.
 *  `perm`: null = any signed-in user; an array = any one of those permissions. */
export function route(perm: string | string[] | null, fn: (c: Ctx) => Promise<unknown>, opts: { allowPasswordChange?: boolean } = {}) {
  return async (req: NextRequest, ctx: { params: Promise<any> }) => {
    try {
      assertSameOrigin(req);
      const user = await currentUser();
      if (!user) throw new HttpError(401, 'Please sign in.');
      if (user.mustChangePassword && !opts.allowPasswordChange) throw new HttpError(403, 'Change your temporary password first.');
      const can = (p: string) => user.permissions.includes(p);
      if (perm && ![perm].flat().some(can)) {
        await audit(req, user.id, `${req.method} ${req.nextUrl.pathname}`, 'Access', null, undefined, 'DENIED');
        throw new HttpError(403, 'Your role does not allow this action.');
      }
      const out = await fn({
        req, user, can, id: (await ctx.params)?.id, query: req.nextUrl.searchParams,
        body: schema => parseBody(req, schema),
        log: (action, type, id, metadata, tx) => audit(req, user.id, action, type, id, metadata, 'SUCCESS', tx),
      });
      return out instanceof Response ? out : NextResponse.json(out ?? { ok: true });
    } catch (e) { return errorResponse(e); }
  };
}

export async function nextNumber(tx: Tx, key: string) {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "Counter" ("key", "value") VALUES (${key}, 1)
    ON CONFLICT ("key") DO UPDATE SET "value" = "Counter"."value" + 1 RETURNING "value"`;
  return rows[0].value;
}

/** Serialises work on one row for the rest of the transaction. */
export async function lockRow(tx: Tx, table: 'Invoice' | 'ClinicalOrder' | 'Prescription' | 'Claim' | 'Refund', id: string) {
  await tx.$queryRawUnsafe(`SELECT "id" FROM "${table}" WHERE "id" = $1 FOR UPDATE`, id);
}

export const found = <T>(x: T | null | undefined, what = 'Record'): T => {
  if (x == null) throw new HttpError(404, `${what} not found.`);
  return x;
};

// ---------- Shared validators ----------
export const text = (max = 200) => z.string().trim().min(1, 'is required').max(max);
export const optText = (max = 200) => z.string().trim().max(max).nullish().transform(v => v || null);
export const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a date')
  .refine(s => { const d = new Date(s + 'T00:00:00Z'); return !isNaN(+d) && d.toISOString().startsWith(s); }, 'is not a real date');
export const timeStr = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be a time');
export const money = z.coerce.number().min(0).max(9_999_999).refine(n => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'can have at most 2 decimal places');
export const password = z.string().min(10, 'must be at least 10 characters').max(200);
export const patientBrief = { id: true, patientNo: true, firstName: true, middleName: true, lastName: true, suffix: true, birthDate: true, sexAtBirth: true } as const;
