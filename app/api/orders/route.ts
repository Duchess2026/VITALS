import { patientBrief, route } from '@/lib/api';
import { db } from '@/lib/db';
import { withViewer } from '@/lib/pacs';

export const GET = route(['lab.work', 'imaging.work'], async ({ can, query }) => {
  const done = query.get('view') === 'done';
  const orders = await db.clinicalOrder.findMany({
    where: { type: { in: [...(can('lab.work') ? ['LABORATORY' as const] : []), ...(can('imaging.work') ? ['IMAGING' as const] : [])] }, status: { in: done ? ['VERIFIED', 'CANCELLED'] : ['ORDERED', 'COLLECTED', 'RESULTED'] } },
    orderBy: { orderedAt: done ? 'desc' : 'asc' }, take: 100,
    include: { imagingStudies: true, signedBy: { select: { fullName: true } }, encounter: { select: { patient: { select: patientBrief } } },
      results: { orderBy: { performedAt: 'desc' }, include: { enteredBy: { select: { fullName: true } }, verifiedBy: { select: { fullName: true } } } } },
  });
  return { orders: orders.map(withViewer) };
});
