import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { route, text } from '@/lib/api';
import { hash } from '@/lib/auth';
import { db } from '@/lib/db';
import { runJobs } from '@/lib/jobs';

export const GET = route('admin.manage', async () => {
  const [clients, messages, outbox] = await Promise.all([
    db.apiClient.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, scopes: true, active: true, lastUsedAt: true } }),
    // The raw message holds patient data, so administrators see only its status.
    db.interfaceMessage.findMany({ orderBy: { receivedAt: 'desc' }, take: 50, select: { id: true, controlId: true, type: true, status: true, error: true, receivedAt: true, client: { select: { name: true } } } }),
    db.outboxMessage.groupBy({ by: ['status'], _count: true }),
  ]);
  return { clients, messages, outbox: outbox.map(o => ({ status: o.status, count: o._count })), configured: { messaging: !!process.env.NOTIFY_WEBHOOK_URL, pacs: !!process.env.PACS_DICOMWEB_URL, viewer: !!process.env.PACS_VIEWER_URL } };
});

/** The key is returned once and cannot be shown again. */
export const POST = route('admin.manage', async ({ body, log }) => {
  const b = await body(z.object({ name: text(80), scopes: z.array(z.enum(['fhir.read', 'lab.write'])).min(1, 'Choose at least one permission.') }));
  const key = 'vtl_' + randomBytes(32).toString('base64url');
  await db.$transaction(async tx => {
    const c = await tx.apiClient.create({ data: { ...b, keyHash: hash(key) } });
    await log('interface.create', 'ApiClient', c.id, { scopes: b.scopes }, tx);
  });
  return { key };
});

/** Runs reminders and message delivery now instead of waiting for the next minute. */
export const PUT = route('admin.manage', async ({ log }) => { const r = await runJobs(); await log('jobs.run', 'System', null, r); return r; });
