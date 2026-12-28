import type { AppointmentStatus } from '@prisma/client';
import { z } from 'zod';
import { dateStr, found, HttpError, optText, route, timeStr } from '@/lib/api';
import { db } from '@/lib/db';
import { notifyPatient, notifyUsers } from '@/lib/notify';
import { assertFuture, assertSlotFree, checkInData } from '@/lib/scheduling';
import { at, dayOf, today } from '@/lib/time';

// IN_CONSULTATION and COMPLETED are set only by opening and signing the encounter.
const NEXT: Partial<Record<AppointmentStatus, AppointmentStatus[]>> = {
  REQUESTED: ['CONFIRMED', 'CHECKED_IN', 'CANCELLED'],
  CONFIRMED: ['CHECKED_IN', 'CANCELLED', 'NO_SHOW'],
  CHECKED_IN: ['CANCELLED'],
};

export const PATCH = route('appointment.write', async ({ id, body, log }) => {
  const b = await body(z.union([
    z.object({ status: z.enum(['CONFIRMED', 'CHECKED_IN', 'CANCELLED', 'NO_SHOW']) }),
    z.object({ date: dateStr, time: timeStr, providerId: optText(40) }),
  ]));
  await db.$transaction(async tx => {
    const a = found(await tx.appointment.findUnique({ where: { id } }), 'Appointment');
    let data;
    if ('status' in b) {
      if (!NEXT[a.status]?.includes(b.status)) throw new HttpError(409, 'The appointment has moved on. Refresh and try again.');
      if (b.status === 'CHECKED_IN' && dayOf(a.startsAt) !== today()) throw new HttpError(400, 'Patients can be checked in only on the day of the appointment.');
      data = b.status === 'CHECKED_IN' ? await checkInData(tx, a.departmentId) : { status: b.status };
    } else {
      if (!['REQUESTED', 'CONFIRMED'].includes(a.status)) throw new HttpError(409, 'Only upcoming appointments can be rescheduled.');
      const startsAt = at(b.date, b.time), endsAt = new Date(startsAt.getTime() + a.endsAt.getTime() - a.startsAt.getTime());
      assertFuture(startsAt);
      if (b.providerId) await assertSlotFree(tx, b.providerId, startsAt, endsAt, id);
      data = { startsAt, endsAt, providerId: b.providerId };
    }
    const { count } = await tx.appointment.updateMany({ where: { id, status: a.status }, data });
    if (!count) throw new HttpError(409, 'The appointment was just changed by someone else. Refresh and try again.');
    const news = 'status' in b ? ({ CONFIRMED: 'Your appointment is confirmed', CANCELLED: 'Your appointment was cancelled' } as Record<string, string>)[b.status] : 'Your appointment was moved to a new time';
    if (news) await notifyPatient(tx, a.patientId, { title: news, link: '/portal' });
    if (a.providerId && 'status' in b && b.status === 'CANCELLED') await notifyUsers(tx, [a.providerId], { title: 'An appointment was cancelled', link: `/appointments?date=${dayOf(a.startsAt)}` });
    await log('status' in b ? `appointment.${b.status.toLowerCase()}` : 'appointment.reschedule', 'Appointment', id, undefined, tx);
  });
});
