import { patientBrief, route } from '@/lib/api';
import { db } from '@/lib/db';
import { dayRange, hourOf, today } from '@/lib/time';

export const GET = route(null, async ({ can, user }) => {
  const range = dayRange(today());
  const [patients, appts, consults, labs, rx, unpaid, seen, departments, recent, results] = await Promise.all([
    db.patient.count(),
    db.appointment.findMany({ where: { startsAt: range }, select: { status: true, departmentId: true } }),
    db.encounter.groupBy({ by: ['status'], where: { startedAt: range }, _count: true }),
    db.clinicalOrder.groupBy({ by: ['type', 'status'], where: { status: { in: ['ORDERED', 'COLLECTED', 'RESULTED'] } }, _count: true }),
    db.prescription.count({ where: { status: { in: ['PENDING', 'PARTIALLY_DISPENSED'] }, encounter: { signedAt: { not: null } } } }),
    db.invoice.count({ where: { status: { in: ['UNPAID', 'PARTIALLY_PAID'] } } }),
    db.appointment.findMany({ where: { OR: [{ checkedInAt: range }, { completedAt: range }] }, select: { checkedInAt: true, completedAt: true } }),
    db.department.findMany({ where: { active: true, isClinical: true }, orderBy: { name: 'asc' } }),
    can('patient.read') ? db.patient.findMany({ take: 5, orderBy: { updatedAt: 'desc' }, select: { ...patientBrief, department: { select: { name: true } }, updatedAt: true } }) : null,
    can('encounter.write') ? db.clinicalOrder.findMany({
      where: { status: 'VERIFIED', signedById: user.id, results: { some: { verifiedAt: { gte: new Date(Date.now() - 7 * 86400_000) } } } },
      take: 10, orderBy: { orderedAt: 'desc' },
      select: { id: true, description: true, encounterId: true, encounter: { select: { patient: { select: patientBrief } } }, results: { where: { verifiedAt: { not: null } }, select: { interpretation: true, verifiedAt: true } } },
    }) : null,
  ]);
  const pend = (type: string, status?: string) => labs.filter(l => l.type === type && (!status || l.status === status)).reduce((n, l) => n + l._count, 0);
  const enc = (...s: string[]) => consults.filter(c => s.includes(c.status)).reduce((n, c) => n + c._count, 0);
  const inRange = (d: Date | null) => d && d >= range.gte && d < range.lt;
  const checkIn = seen.filter(a => inRange(a.checkedInAt)).map(a => hourOf(a.checkedInAt!));
  const done = seen.filter(a => inRange(a.completedAt)).map(a => hourOf(a.completedAt!));
  const hours = [8, 17, ...checkIn, ...done];
  const flow = [];
  for (let h = Math.min(...hours); h <= Math.max(...hours); h++) flow.push({ hour: h, checkedIn: checkIn.filter(x => x === h).length, completed: done.filter(x => x === h).length });
  return {
    stats: {
      patients, appointments: appts.filter(a => !['CANCELLED', 'NO_SHOW'].includes(a.status)).length, unconfirmed: appts.filter(a => a.status === 'REQUESTED').length,
      consultations: enc('IN_PROGRESS', 'SIGNED', 'AMENDED'), inProgress: enc('IN_PROGRESS'),
      lab: pend('LABORATORY'), labToVerify: pend('LABORATORY', 'RESULTED'), imaging: pend('IMAGING'), rx, unpaid,
    },
    flow,
    departments: departments.map(d => ({ id: d.id, name: d.name, waiting: appts.filter(a => a.departmentId === d.id && a.status === 'CHECKED_IN').length, inConsultation: appts.filter(a => a.departmentId === d.id && a.status === 'IN_CONSULTATION').length })),
    recent, results,
  };
});
