import { Prisma } from '@prisma/client';
import { dateStr, route } from '@/lib/api';
import { db } from '@/lib/db';
import { dayRange } from '@/lib/time';

const PAGE = 50;
export const GET = route('audit.read', async ({ query }) => {
  const page = Math.max(1, Number(query.get('page')) || 1), q = (query.get('q') || '').trim(), day = query.get('date'), outcome = query.get('outcome');
  const like = { contains: q, mode: 'insensitive' as const };
  const where: Prisma.AuditLogWhereInput = {
    ...(q ? { OR: [{ action: like }, { resourceId: q }, { actor: { fullName: like } }] } : {}),
    ...(day ? { createdAt: dayRange(dateStr.parse(day)) } : {}), ...(outcome ? { outcome } : {}),
  };
  const [total, entries] = await Promise.all([db.auditLog.count({ where }), db.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * PAGE, take: PAGE, include: { actor: { select: { fullName: true } } } })]);
  return { total, page, pages: Math.max(1, Math.ceil(total / PAGE)), entries };
});
