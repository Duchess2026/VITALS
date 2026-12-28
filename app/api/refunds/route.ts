import { patientBrief, route } from '@/lib/api';
import { db } from '@/lib/db';

export const GET = route(['refund.approve', 'billing.write'], async () => ({ refunds: await db.refund.findMany({ orderBy: [{ status: 'asc' }, { requestedAt: 'desc' }], take: 100, include: {
  requestedBy: { select: { fullName: true } }, decidedBy: { select: { fullName: true } }, payment: { select: { method: true, amount: true, referenceNo: true, invoice: { select: { id: true, invoiceNo: true, patient: { select: patientBrief } } } } } } }) }));
