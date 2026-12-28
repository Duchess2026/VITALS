import { portalRoute } from '@/lib/portal';
import { db } from '@/lib/db';

/** What a patient sees. Clinical notes, unshared results and staff comments are left out. */
export const GET = portalRoute(async ({ patientId, accountId, log }) => {
  const [patient, appointments, results, prescriptions, visits, invoices, notifications, providers] = await Promise.all([
    db.patient.findUniqueOrThrow({ where: { id: patientId }, select: { patientNo: true, firstName: true, lastName: true, birthDate: true, phone: true, email: true, address: true, allergies: { where: { active: true }, select: { id: true, substance: true, reaction: true } } } }),
    db.appointment.findMany({ where: { patientId }, orderBy: { startsAt: 'desc' }, take: 50, select: { id: true, startsAt: true, status: true, department: { select: { name: true } }, provider: { select: { fullName: true } } } }),
    db.diagnosticResult.findMany({ where: { releasedToPatientAt: { not: null }, order: { encounter: { patientId } } }, orderBy: { releasedToPatientAt: 'desc' }, select: { id: true, result: true, interpretation: true, performedAt: true, order: { select: { description: true, signedBy: { select: { fullName: true } } } } } }),
    db.prescription.findMany({ where: { status: { notIn: ['CANCELLED', 'REJECTED'] }, encounter: { patientId, signedAt: { not: null } } }, orderBy: { prescribedAt: 'desc' }, take: 50, select: { id: true, dose: true, route: true, frequency: true, duration: true, instructions: true, quantity: true, quantityDispensed: true, status: true, prescribedAt: true, medication: { select: { genericName: true, strength: true } } } }),
    db.encounter.findMany({ where: { patientId, signedAt: { not: null } }, orderBy: { startedAt: 'desc' }, take: 50, select: { id: true, startedAt: true, provider: { select: { fullName: true } }, department: { select: { name: true } } } }),
    db.invoice.findMany({ where: { patientId, status: { not: 'VOID' } }, orderBy: { issuedAt: 'desc' }, take: 50, select: { id: true, invoiceNo: true, issuedAt: true, total: true, status: true, payments: { select: { amount: true } } } }),
    db.notification.findMany({ where: { portalAccountId: accountId }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, title: true, body: true, readAt: true, createdAt: true } }),
    db.user.findMany({ where: { status: 'ACTIVE', schedules: { some: {} } }, orderBy: { fullName: 'asc' }, select: { id: true, fullName: true, department: { select: { name: true } } } }),
  ]);
  await log('portal.view', 'Patient', patientId);
  return { patient, appointments, results, prescriptions, visits, invoices, notifications, providers };
});

/** Marks the patient's messages as read. */
export const PATCH = portalRoute(async ({ accountId }) => { await db.notification.updateMany({ where: { portalAccountId: accountId, readAt: null }, data: { readAt: new Date() } }); });
