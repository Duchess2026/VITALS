import { z } from 'zod';
import { dateStr, HttpError, optText, route, text } from '@/lib/api';
import { db } from '@/lib/db';
import { dayRange } from '@/lib/time';

const own = (id: string, userId: string, all: boolean) => { if (!all && id !== userId) throw new HttpError(403, 'You can change only your own schedule.'); };

export const POST = route(['schedule.write', 'encounter.write'], async ({ id, user, can, body, log }) => {
  own(id, user.id, can('schedule.write'));
  const b = await body(z.object({ from: dateStr, to: dateStr, reason: optText(200) }).refine(x => x.from <= x.to, 'The last day is before the first day.'));
  const r = dayRange(b.from, b.to);
  return db.$transaction(async tx => {
    const t = await tx.providerTimeOff.create({ data: { providerId: id, startsAt: r.gte, endsAt: r.lt, reason: b.reason } });
    await log('schedule.time_off', 'User', id, { from: b.from, to: b.to }, tx);
    // Existing bookings are reported, not cancelled: someone has to call those patients.
    const affected = await tx.appointment.count({ where: { providerId: id, status: { in: ['REQUESTED', 'CONFIRMED'] }, startsAt: r } });
    return { id: t.id, affected };
  });
});

export const DELETE = route(['schedule.write', 'encounter.write'], async ({ id, user, can, body, log }) => {
  own(id, user.id, can('schedule.write'));
  const { timeOffId } = await body(z.object({ timeOffId: text(40) }));
  await db.$transaction(async tx => {
    await tx.providerTimeOff.delete({ where: { id: timeOffId, providerId: id } });
    await log('schedule.time_off_remove', 'User', id, undefined, tx);
  });
});
