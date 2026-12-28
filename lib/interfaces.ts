import type { NextRequest } from 'next/server';
import { HttpError } from './api';
import { hash } from './auth';
import { db } from './db';

export async function apiClient(req: NextRequest, scope: string) {
  const key = req.headers.get('authorization')?.match(/^Bearer (vtl_\S+)$/)?.[1];
  const c = key ? await db.apiClient.findUnique({ where: { keyHash: hash(key) } }) : null;
  if (!c?.active) throw new HttpError(401, 'A valid interface key is required.');
  if (!c.scopes.includes(scope)) throw new HttpError(403, `This key does not allow ${scope}.`);
  if (!c.lastUsedAt || c.lastUsedAt.getTime() < Date.now() - 60_000) await db.apiClient.update({ where: { id: c.id }, data: { lastUsedAt: new Date() } });
  return c;
}
