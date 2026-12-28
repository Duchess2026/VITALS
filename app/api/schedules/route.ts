import { route } from '@/lib/api';
import { db } from '@/lib/db';

export const GET = route('appointment.read', async ({ user, can }) => ({
  providers: (await db.user.findMany({
    where: { status: 'ACTIVE', role: { permissions: { some: { permission: { key: 'encounter.write' } } } } }, orderBy: { fullName: 'asc' },
    select: { id: true, fullName: true, department: { select: { name: true } }, schedules: { orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }] }, timeOff: { where: { endsAt: { gte: new Date() } }, orderBy: { startsAt: 'asc' } } },
  })).map(p => { const canEdit = can('schedule.write') || p.id === user.id; return { ...p, canEdit, timeOff: p.timeOff.map(t => ({ ...t, reason: canEdit ? t.reason : null })) }; }),
}));
