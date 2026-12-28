import { z } from 'zod';
import { dateStr, found, HttpError, optText, text, timeStr } from '@/lib/api';
import { db } from '@/lib/db';
import { notifyPermission } from '@/lib/notify';
import { portalRoute } from '@/lib/portal';
import { assertSlotFree, freeSlots } from '@/lib/scheduling';
import { at, dayOf, today } from '@/lib/time';

const MAX_OPEN = 3, DAYS_AHEAD = 60;
const day = dateStr.refine(d => d >= today() && d <= dayOf(new Date(Date.now() + DAYS_AHEAD * 86400_000)), `must be within the next ${DAYS_AHEAD} days`);

export const GET = portalRoute(async ({ query }) => ({ slots: (await freeSlots(db, text(40).parse(query.get('providerId')), day.parse(query.get('date')))).slots }));

/** A request holds the slot until the front desk confirms or cancels it. */
export const POST = portalRoute(async ({ patientId, body, log }) => {
  const b = await body(z.object({ providerId: text(40), date: day, time: timeStr, reason: optText(300) }));
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'patient-' + patientId}))`;
    if (await tx.appointment.count({ where: { patientId, requestedOnline: true, status: 'REQUESTED', startsAt: { gte: new Date() } } }) >= MAX_OPEN) throw new HttpError(409, `You already have ${MAX_OPEN} requests waiting. Cancel one or call the clinic.`);
    const provider = found(await tx.user.findFirst({ where: { id: b.providerId, status: 'ACTIVE', schedules: { some: {} } } }), 'Provider');
    if (!provider.departmentId) throw new HttpError(409, 'This provider cannot be booked online.');
    const slot = (await freeSlots(tx, b.providerId, b.date)).slots.find(s => s.time === b.time);
    if (!slot) throw new HttpError(409, 'That time is no longer available. Choose another one.');
    const startsAt = at(b.date, b.time), endsAt = new Date(startsAt.getTime() + slot.minutes * 60_000);
    await assertSlotFree(tx, b.providerId, startsAt, endsAt);
    const a = await tx.appointment.create({ data: { patientId, providerId: b.providerId, departmentId: provider.departmentId, startsAt, endsAt, reason: b.reason, requestedOnline: true } });
    await notifyPermission(tx, 'appointment.write', { title: 'Online appointment request', link: `/appointments?date=${b.date}` });
    await log('portal.appointment_request', 'Appointment', a.id, undefined, tx);
  });
});
