import { z } from 'zod';
import { found, HttpError, optText, route, text } from '@/lib/api';
import { requireChart } from '@/lib/care';
import { db } from '@/lib/db';

const num = (min: number, max: number, int = true) => z.preprocess(v => (v === '' || v == null ? null : v),
  (int ? z.coerce.number().int() : z.coerce.number()).min(min).max(max).nullable());

export const POST = route('triage.write', async ({ user, body, log }) => {
  const b = await body(z.object({
    patientId: text(40), appointmentId: optText(40),
    systolic: num(40, 300), diastolic: num(20, 200), heartRate: num(20, 300), respRate: num(4, 100),
    temperature: num(25, 45, false), spo2: num(30, 100), weightKg: num(0.3, 500, false), heightCm: num(20, 260, false), painScore: num(0, 10),
    notes: optText(2000),
  }).refine(v => (v.systolic == null) === (v.diastolic == null), 'Enter both blood pressure values.')
    .refine(v => v.systolic == null || v.systolic > v.diastolic!, 'Systolic pressure must be higher than diastolic.')
    .refine(v => [v.systolic, v.heartRate, v.respRate, v.temperature, v.spo2, v.weightKg, v.heightCm, v.painScore].some(x => x != null), 'Enter at least one measurement.'));
  await requireChart(user, b.patientId);
  await db.$transaction(async tx => {
    if (b.appointmentId && found(await tx.appointment.findUnique({ where: { id: b.appointmentId } }), 'Appointment').patientId !== b.patientId)
      throw new HttpError(400, 'That appointment belongs to a different patient.');
    const v = await tx.vitalSign.create({ data: { ...b, recordedById: user.id } });
    await log('vitals.create', 'VitalSign', v.id, { patientId: b.patientId }, tx);
  });
});
