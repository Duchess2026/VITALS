import { found, HttpError, route } from '@/lib/api';
import { db } from '@/lib/db';
import { findStudies } from '@/lib/pacs';

/** Looks the order up in the PACS and links matching studies. */
export const POST = route('imaging.work', async ({ id, log }) => {
  const o = found(await db.clinicalOrder.findUnique({ where: { id }, include: { encounter: { include: { patient: true } } } }), 'Order');
  if (o.type !== 'IMAGING' || !o.accessionNo) throw new HttpError(409, 'Mark the imaging order as performed first.');
  const patientNo = o.encounter.patient.patientNo, studies = (await findStudies(o.accessionNo)).filter(s => s.accessionNo === o.accessionNo);
  if (studies.some(s => s.patientNo !== patientNo)) throw new HttpError(409, 'The PACS study with this accession number belongs to a different patient ID. Nothing was linked.');
  for (const s of studies) {
    const seen = await db.imagingStudy.findUnique({ where: { studyUid: s.studyUid } });
    if (seen && seen.orderId !== id) throw new HttpError(409, 'That study is already linked to another order.');
    if (!seen) await db.imagingStudy.create({ data: { orderId: id, studyUid: s.studyUid, modality: s.modality, description: s.description } });
  }
  await log('order.link_images', 'ClinicalOrder', id, { found: studies.length });
  return { found: studies.length };
});
