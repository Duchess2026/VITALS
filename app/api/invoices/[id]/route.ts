import { found, patientBrief, route } from '@/lib/api';
import { db } from '@/lib/db';

export const GET = route('billing.write', async ({ id }) => found(await db.invoice.findUnique({ where: { id },
  include: { patient: { select: { ...patientBrief, address: true, coverages: { where: { active: true }, include: { payer: true } } } }, claims: { orderBy: { createdAt: 'desc' }, include: { coverage: { include: { payer: true } } } }, items: true, payments: { orderBy: { receivedAt: 'asc' }, include: { receivedBy: { select: { fullName: true } }, refunds: { orderBy: { requestedAt: 'asc' }, include: { requestedBy: { select: { fullName: true } }, decidedBy: { select: { fullName: true } } } } } } } }), 'Invoice'));
