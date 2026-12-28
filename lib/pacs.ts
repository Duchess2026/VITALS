import { HttpError } from './api';

/** Adds a link that opens the study in the configured viewer. */
export const withViewer = <T extends { imagingStudies: { studyUid: string }[] }>(o: T) => ({
  ...o, imagingStudies: o.imagingStudies.map(s => ({ ...s, viewerUrl: process.env.PACS_VIEWER_URL?.replace('{studyUid}', encodeURIComponent(s.studyUid)) ?? null })),
});

/** DICOMweb (QIDO-RS) search by accession number. */
export async function findStudies(accessionNo: string) {
  const base = process.env.PACS_DICOMWEB_URL;
  if (!base) throw new HttpError(503, 'No PACS is configured. Set PACS_DICOMWEB_URL.');
  let list: any;
  try {
    const res = await fetch(`${base.replace(/\/$/, '')}/studies?AccessionNumber=${encodeURIComponent(accessionNo)}&includefield=00081030`, {
      headers: { Accept: 'application/dicom+json', ...(process.env.PACS_AUTHORIZATION ? { Authorization: process.env.PACS_AUTHORIZATION } : {}) }, signal: AbortSignal.timeout(15_000) });
    if (res.status === 204) return [];
    if (!res.ok) throw new Error(String(res.status));
    list = await res.json();
  } catch { throw new HttpError(502, 'The PACS did not answer correctly. Try again later.'); }
  const tag = (d: any, t: string) => d?.[t]?.Value?.[0];
  return (Array.isArray(list) ? list : []).map(d => ({
    studyUid: String(tag(d, '0020000D') ?? ''), accessionNo: String(tag(d, '00080050') ?? ''), patientNo: String(tag(d, '00100020') ?? ''),
    modality: (d?.['00080061']?.Value ?? []).join('/') || null, description: tag(d, '00081030') ? String(tag(d, '00081030')).slice(0, 200) : null,
  })).filter(s => /^[0-9.]{1,64}$/.test(s.studyUid));
}
