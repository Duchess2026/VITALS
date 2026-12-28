import { z } from 'zod';
import { route } from '@/lib/api';
import { db } from '@/lib/db';

export const GET = route(null, async ({ user, query }) => {
  const unread = await db.notification.count({ where: { userId: user.id, readAt: null } });
  return query.get('count') ? { unread } : { unread, notifications: await db.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 100 }) };
});
/** Marks one notification, or all of them, as read. */
export const PATCH = route(null, async ({ user, body }) => {
  const { id } = await body(z.object({ id: z.string().optional() }));
  await db.notification.updateMany({ where: { userId: user.id, readAt: null, id }, data: { readAt: new Date() } });
});
