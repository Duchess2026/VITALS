import { HttpError, route } from '@/lib/api';
import { db } from '@/lib/db';
import { editable } from '@/lib/encounter';

export const POST = route('encounter.write', async ({ id, user, log }) => {
  await db.$transaction(async tx => {
    const e = await editable(tx, id, user.id);
    const missing = [!e.chiefComplaint && 'chief complaint', !e.assessment && 'assessment', !e.plan && 'plan', !e.diagnoses.length && 'at least one diagnosis'].filter(Boolean);
    if (missing.length) throw new HttpError(400, `Before signing, complete: ${missing.join(', ')}.`);
    const now = new Date();
    await tx.encounter.update({ where: { id }, data: { status: 'SIGNED', signedAt: now } });
    if (e.appointmentId) await tx.appointment.update({ where: { id: e.appointmentId }, data: { status: 'COMPLETED', completedAt: now } });
    const fee = await tx.service.findFirst({ where: { category: 'CONSULTATION', active: true, OR: [{ departmentId: e.departmentId }, { departmentId: null }] }, orderBy: { departmentId: { sort: 'asc', nulls: 'last' } } });
    if (fee) await tx.charge.create({ data: { patientId: e.patientId, description: fee.name, unitPrice: fee.price, source: `encounter:${id}` } });
    await log('encounter.sign', 'Encounter', id, { patientId: e.patientId }, tx);
  });
});
