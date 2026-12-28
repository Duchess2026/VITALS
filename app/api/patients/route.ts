import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { HttpError, nextNumber, patientBrief, route } from '@/lib/api';
import { db } from '@/lib/db';
import { patientInput } from '@/lib/patient';
import { today } from '@/lib/time';

const PAGE = 25;

export const GET = route('patient.read', async ({ query }) => {
  const terms = (query.get('q') || '').trim().split(/\s+/).filter(Boolean).slice(0, 6);
  const page = Math.max(1, Number(query.get('page')) || 1);
  const like = (contains: string) => ({ contains, mode: 'insensitive' as const });
  const where: Prisma.PatientWhereInput = { AND: terms.map(t => ({ OR: [
    { firstName: like(t) }, { middleName: like(t) }, { lastName: like(t) }, { patientNo: like(t) }, { phone: like(t) }, { department: { name: like(t) } },
  ] })) };
  const [total, patients] = await Promise.all([
    db.patient.count({ where }),
    db.patient.findMany({ where, skip: (page - 1) * PAGE, take: PAGE, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      select: { ...patientBrief, phone: true, status: true, department: { select: { name: true } },
        appointments: { where: { checkedInAt: { not: null } }, orderBy: { startsAt: 'desc' }, take: 1, select: { startsAt: true } } } }),
  ]);
  return { total, page, pages: Math.max(1, Math.ceil(total / PAGE)), patients };
});

export const POST = route('patient.write', async ({ body, log }) => {
  const { confirmDuplicate, privacyConsent, ...data } = await body(patientInput.extend({
    confirmDuplicate: z.boolean().optional(),
    privacyConsent: z.literal(true, { errorMap: () => ({ message: 'must be acknowledged by the patient' }) }),
  }));
  if (!confirmDuplicate) {
    const duplicates = await db.patient.findMany({
      where: { birthDate: data.birthDate, lastName: { equals: data.lastName, mode: 'insensitive' }, firstName: { equals: data.firstName, mode: 'insensitive' } },
      select: { ...patientBrief, phone: true },
    });
    if (duplicates.length) throw new HttpError(409, 'A patient with this name and birth date is already registered.', { duplicates });
  }
  return db.$transaction(async tx => {
    const year = today().slice(0, 4);
    const n = await nextNumber(tx, `patient-${year}`);
    const p = await tx.patient.create({ data: { ...data, privacyConsentAt: new Date(), patientNo: `VT-${year}-${String(n).padStart(5, '0')}` } });
    await log('patient.create', 'Patient', p.id, { duplicateOverride: !!confirmDuplicate }, tx);
    return { id: p.id, patientNo: p.patientNo };
  });
});
