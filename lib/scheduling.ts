import { HttpError, nextNumber, type Tx } from './api';
import { at, dayOf, dayRange, timeOf, today } from './time';

export const assertFuture = (d: Date) => {
  if (d.getTime() < Date.now() - 5 * 60_000) throw new HttpError(400, 'Choose a time that has not passed.');
};

const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

/** Providers with no shifts at all have not set a schedule and can be booked at any time. */
async function assertWorking(tx: Tx, providerId: string, startsAt: Date, endsAt: Date) {
  const off = await tx.providerTimeOff.findFirst({ where: { providerId, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } } });
  if (off) throw new HttpError(409, 'This provider is on leave at that time.');
  const shifts = await tx.providerSchedule.findMany({ where: { providerId } });
  if (!shifts.length) return;
  const day = dayOf(startsAt), from = timeOf(startsAt), to = timeOf(endsAt);
  if (dayOf(endsAt) !== day || !shifts.some(s => s.weekday === weekdayOf(day) && s.startTime <= from && to <= s.endTime))
    throw new HttpError(409, 'This is outside the provider\'s working hours.');
}

/** Free slots on one day. `scheduled` is false when the provider has no shifts at all. */
export async function freeSlots(tx: Tx, providerId: string, day: string) {
  const range = dayRange(day);
  const [shifts, off, busy] = await Promise.all([
    tx.providerSchedule.findMany({ where: { providerId }, orderBy: { startTime: 'asc' } }),
    tx.providerTimeOff.findMany({ where: { providerId, startsAt: { lt: range.lt }, endsAt: { gt: range.gte } } }),
    tx.appointment.findMany({ where: { providerId, walkIn: false, status: { notIn: ['CANCELLED', 'NO_SHOW', 'COMPLETED'] }, startsAt: { lt: range.lt }, endsAt: { gt: range.gte } }, select: { startsAt: true, endsAt: true } }),
  ]);
  const slots: { time: string; minutes: number }[] = [];
  for (const s of shifts.filter(x => x.weekday === weekdayOf(day))) {
    const end = at(day, s.endTime).getTime(), step = s.slotMinutes * 60_000;
    for (let t = at(day, s.startTime).getTime(); t + step <= end; t += step)
      if (t > Date.now() && ![...off, ...busy].some(b => b.startsAt.getTime() < t + step && b.endsAt.getTime() > t)) slots.push({ time: timeOf(new Date(t)), minutes: s.slotMinutes });
  }
  return { scheduled: shifts.length > 0, slots };
}

/** The lock makes two people booking the same provider at once wait for each other. */
export async function assertSlotFree(tx: Tx, providerId: string, startsAt: Date, endsAt: Date, exceptId?: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'provider-' + providerId}))`;
  await assertWorking(tx, providerId, startsAt, endsAt);
  const clash = await tx.appointment.findFirst({ where: {
    providerId, walkIn: false, id: { not: exceptId }, status: { notIn: ['CANCELLED', 'NO_SHOW', 'COMPLETED'] }, startsAt: { lt: endsAt }, endsAt: { gt: startsAt },
  } });
  if (clash) throw new HttpError(409, 'This provider already has an appointment at that time.');
}

export async function checkInData(tx: Tx, departmentId: string) {
  return { status: 'CHECKED_IN' as const, checkedInAt: new Date(), queueNo: await nextNumber(tx, `queue-${departmentId}-${today()}`) };
}
