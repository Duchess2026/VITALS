import { z } from 'zod';
import { found, HttpError, optText, route, text } from '@/lib/api';
import { requireChart } from '@/lib/care';
import { db } from '@/lib/db';
import { withViewer } from '@/lib/pacs';
import { editable } from '@/lib/encounter';

export const GET = route('chart.read', async ({ id, user, log }) => {
  const e = found(await db.encounter.findUnique({ where: { id }, include: {
    patient: { include: { allergies: { where: { active: true } }, vitals: { orderBy: { recordedAt: 'desc' }, take: 1, include: { recordedBy: { select: { fullName: true } } } } } },
    provider: { select: { fullName: true } }, department: { select: { name: true } }, appointment: { select: { reason: true } }, diagnoses: { orderBy: { primary: 'desc' } },
    orders: { orderBy: { orderedAt: 'asc' }, include: { imagingStudies: true, results: { where: { verifiedAt: { not: null } }, include: { verifiedBy: { select: { fullName: true } } } } } },
    prescriptions: { orderBy: { prescribedAt: 'asc' }, include: { medication: { select: { genericName: true, brandName: true, strength: true, form: true } } } },
    addenda: { orderBy: { createdAt: 'asc' }, include: { author: { select: { fullName: true } } } },
  } }), 'Encounter');
  if (!e.signedAt && e.providerId !== user.id) throw new HttpError(403, 'This note is still being written by another physician.');
  await requireChart(user, e.patientId);
  await log('encounter.view', 'Encounter', id, { patientId: e.patientId });
  return { ...e, orders: e.orders.map(withViewer), isAuthor: e.providerId === user.id, canEdit: e.providerId === user.id && !e.signedAt };
});

export const PATCH = route('encounter.write', async ({ id, user, body, log }) => {
  const { diagnoses, ...note } = await body(z.object({
    chiefComplaint: optText(500), history: optText(10000), examination: optText(10000), assessment: optText(10000), plan: optText(10000),
    diagnoses: z.array(z.object({ code: optText(20), description: text(300), primary: z.boolean() })).max(30)
      .refine(d => d.filter(x => x.primary).length <= 1, 'Mark only one primary diagnosis.'),
  }));
  await db.$transaction(async tx => {
    await editable(tx, id, user.id);
    await tx.diagnosis.deleteMany({ where: { encounterId: id } });
    await tx.encounter.update({ where: { id }, data: { ...note, diagnoses: { create: diagnoses } } });
    await log('encounter.save', 'Encounter', id, undefined, tx);
  });
});

/** Discards an encounter opened by mistake, and puts the patient back in the queue. */
export const DELETE = route('encounter.write', async ({ id, user, log }) => {
  await db.$transaction(async tx => {
    const e = await editable(tx, id, user.id);
    if (e.chiefComplaint || e.history || e.examination || e.assessment || e.plan || e.diagnoses.length || e._count.orders || e._count.prescriptions)
      throw new HttpError(409, 'Only an empty encounter can be discarded.');
    await tx.encounter.delete({ where: { id } });
    if (e.appointmentId) await tx.appointment.update({ where: { id: e.appointmentId }, data: { status: 'CHECKED_IN' } });
    await log('encounter.discard', 'Encounter', id, { patientId: e.patientId }, tx);
  });
});
