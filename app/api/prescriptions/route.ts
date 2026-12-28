import { patientBrief, route } from '@/lib/api';
import { db } from '@/lib/db';

export const GET = route('rx.dispense', async ({ query }) => {
  const done = query.get('view') === 'done';
  const prescriptions = await db.prescription.findMany({
    where: { status: done ? { in: ['DISPENSED', 'REJECTED', 'CLOSED'] } : { in: ['PENDING', 'PARTIALLY_DISPENSED'] }, encounter: { signedAt: { not: null } } },
    orderBy: done ? { prescribedAt: 'desc' } : { prescribedAt: 'asc' }, take: 100,
    include: { medication: true, dispensedBy: { select: { fullName: true } },
      encounter: { select: { provider: { select: { fullName: true } }, patient: { select: { ...patientBrief, allergies: { where: { active: true }, select: { substance: true, reaction: true, severity: true } } } } } } },
  });
  return { prescriptions };
});
