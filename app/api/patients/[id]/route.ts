import { z } from 'zod';
import { found, route } from '@/lib/api';
import { chartAccess } from '@/lib/care';
import { db } from '@/lib/db';
import { patientInput } from '@/lib/patient';

export const GET = route('patient.read', async ({ id, can, user, log }) => {
  const patient = found(await db.patient.findUnique({ where: { id }, include: { department: { select: { name: true } } } }), 'Patient');
  const access = can('chart.read') ? await chartAccess(user, id) : null, chart = !!access;
  // Records officers handle documents for every patient; clinicians need to be on the care team.
  const docs = can('document.read') && (chart || !can('chart.read'));
  const [allergies, encounters, vitals, documents, appointments, careTeam, coverages, portal] = await Promise.all([
    chart || can('rx.dispense') ? db.allergy.findMany({ where: { patientId: id, active: true }, orderBy: { createdAt: 'desc' } }) : null,
    chart ? db.encounter.findMany({
      where: { patientId: id, OR: [{ signedAt: { not: null } }, { providerId: user.id }] }, orderBy: { startedAt: 'desc' },
      include: {
        provider: { select: { fullName: true } }, department: { select: { name: true } }, diagnoses: true,
        orders: { include: { results: { where: { verifiedAt: { not: null } } } } },
        prescriptions: { include: { medication: { select: { genericName: true, strength: true } } } },
      },
    }) : null,
    chart ? db.vitalSign.findMany({ where: { patientId: id }, orderBy: { recordedAt: 'desc' }, take: 20, include: { recordedBy: { select: { fullName: true } } } }) : null,
    docs ? db.patientDocument.findMany({ where: { patientId: id }, orderBy: { createdAt: 'desc' }, select: { id: true, type: true, title: true, mimeType: true, sizeBytes: true, createdAt: true, uploadedBy: { select: { fullName: true } } } }) : null,
    can('appointment.read') ? db.appointment.findMany({ where: { patientId: id }, orderBy: { startsAt: 'desc' }, take: 20, include: { department: { select: { name: true } }, provider: { select: { fullName: true } } } }) : null,
    chart || can('careteam.write') ? db.careTeamMember.findMany({ where: { patientId: id, endedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, orderBy: { createdAt: 'asc' }, include: { user: { select: { fullName: true, role: { select: { name: true } } } } } }) : null,
    can('claim.write') ? db.coverage.findMany({ where: { patientId: id, active: true }, include: { payer: true } }) : null,
    can('patient.write') ? db.portalAccount.findUnique({ where: { patientId: id }, select: { email: true, active: true, activationExpires: true, lastLoginAt: true } }) : null,
  ]);
  await log('patient.view', 'Patient', id, access ? { access } : undefined);
  return { careTeam, coverages, portal, chartLocked: can('chart.read') && !chart, canManageTeam: can('careteam.write') || (chart && access !== 'emergency' && can('encounter.write')), patient, allergies, encounters, vitals, documents, appointments };
});

export const PATCH = route('patient.write', async ({ id, body, log }) => {
  const data = await body(patientInput.extend({ status: z.enum(['ACTIVE', 'INACTIVE', 'DECEASED']) }).partial());
  await db.$transaction(async tx => {
    await tx.patient.update({ where: { id }, data });
    await log('patient.update', 'Patient', id, { fields: Object.keys(data) }, tx);
  });
});
