import { z } from 'zod';
import { dateStr, optText, patientBrief, route, text, timeStr } from '@/lib/api';
import { db } from '@/lib/db';
import { assertFuture, assertSlotFree, checkInData } from '@/lib/scheduling';
import { notifyUsers } from '@/lib/notify';
import { at, dayOf, dayRange, today } from '@/lib/time';

export const GET = route('appointment.read', async ({ query, can }) => {
  const day = dateStr.parse(query.get('date') || today());
  const appointments = await db.appointment.findMany({
    where: { startsAt: dayRange(day), departmentId: query.get('departmentId') || undefined, providerId: query.get('providerId') || undefined },
    orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    include: { patient: { select: patientBrief }, department: { select: { name: true } }, provider: { select: { fullName: true } },
      encounter: { select: { id: true, providerId: true } }, vitals: { select: { id: true } } },
  });
  return { date: day, appointments: appointments.map(({ reason, ...a }) => ({ ...a, reason: can('chart.read') || can('appointment.write') ? reason : null })) };
});

export const POST = route('appointment.write', async ({ body, log }) => {
  const b = await body(z.object({ patientId: text(40), departmentId: text(40), providerId: optText(40), reason: optText(300), walkIn: z.boolean().default(false),
    date: dateStr.optional(), time: timeStr.optional(), minutes: z.coerce.number().int().min(5).max(240).default(30) })
    .refine(x => x.walkIn || (x.date && x.time), 'Choose a date and time.'));
  const startsAt = b.walkIn ? new Date() : at(b.date!, b.time);
  const endsAt = new Date(startsAt.getTime() + b.minutes * 60_000);
  if (!b.walkIn) assertFuture(startsAt);
  return db.$transaction(async tx => {
    // Walk-ins join the queue, so they do not reserve a slot.
    if (!b.walkIn && b.providerId) await assertSlotFree(tx, b.providerId, startsAt, endsAt);
    const a = await tx.appointment.create({ data: {
      patientId: b.patientId, departmentId: b.departmentId, providerId: b.providerId, reason: b.reason, walkIn: b.walkIn, startsAt, endsAt,
      ...(b.walkIn ? await checkInData(tx, b.departmentId) : {}),
    } });
    if (b.providerId) await notifyUsers(tx, [b.providerId], { title: b.walkIn ? 'A walk-in patient is waiting for you' : 'New appointment booked', link: `/appointments?date=${dayOf(startsAt)}` });
    await log('appointment.create', 'Appointment', a.id, { patientId: b.patientId, walkIn: b.walkIn }, tx);
    return { id: a.id, queueNo: a.queueNo };
  });
});
