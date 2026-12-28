import { HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import { notifyPermission, notifyUsers } from '@/lib/notify';
import { portalRoute } from '@/lib/portal';
import { dayOf } from '@/lib/time';

export const DELETE = portalRoute(async ({ id, patientId, log }) => {
  await db.$transaction(async tx => {
    const { count } = await tx.appointment.updateMany({ where: { id, patientId, status: { in: ['REQUESTED', 'CONFIRMED'] }, startsAt: { gt: new Date() } }, data: { status: 'CANCELLED' } });
    if (!count) throw new HttpError(409, 'This appointment can no longer be cancelled online. Please call the clinic.');
    const a = await tx.appointment.findUniqueOrThrow({ where: { id } }), m = { title: 'A patient cancelled an appointment online', link: `/appointments?date=${dayOf(a.startsAt)}` };
    await notifyPermission(tx, 'appointment.write', m);
    if (a.providerId) await notifyUsers(tx, [a.providerId], m);
    await log('portal.appointment_cancel', 'Appointment', id, undefined, tx);
  });
});
