import { z } from 'zod';
import { dateStr, HttpError, route, timeStr } from '@/lib/api';
import { db } from '@/lib/db';
import { freeSlots } from '@/lib/scheduling';
import { today } from '@/lib/time';

/** Free slots for one provider on one day. */
export const GET = route('appointment.read', async ({ id, query }) => freeSlots(db, id, dateStr.parse(query.get('date') || today())));

/** Replaces the weekly shifts. */
export const PUT = route(['schedule.write', 'encounter.write'], async ({ id, user, can, body, log }) => {
  if (!can('schedule.write') && id !== user.id) throw new HttpError(403, 'You can change only your own schedule.');
  const { shifts } = await body(z.object({ shifts: z.array(z.object({ weekday: z.number().int().min(0).max(6), startTime: timeStr, endTime: timeStr, slotMinutes: z.coerce.number().int().min(5).max(240) })
    .refine(s => s.startTime < s.endTime, 'A shift must end after it starts.')).max(30) }));
  for (const [i, a] of shifts.entries()) if (shifts.some((b, j) => j > i && a.weekday === b.weekday && a.startTime < b.endTime && b.startTime < a.endTime)) throw new HttpError(400, 'Two shifts on the same day overlap.');
  await db.$transaction(async tx => {
    await tx.providerSchedule.deleteMany({ where: { providerId: id } });
    await tx.providerSchedule.createMany({ data: shifts.map(s => ({ ...s, providerId: id })) });
    await log('schedule.update', 'User', id, { shifts: shifts.length }, tx);
  });
});
