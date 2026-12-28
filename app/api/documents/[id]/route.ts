import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { found, HttpError, route } from '@/lib/api';
import { requireChart } from '@/lib/care';
import { db } from '@/lib/db';
import { storageDir } from '@/lib/storage';

export const GET = route('document.read', async ({ id, user, can, log }) => {
  const d = found(await db.patientDocument.findUnique({ where: { id } }), 'Document');
  if (can('chart.read')) await requireChart(user, d.patientId);
  const bytes = await readFile(path.join(storageDir(), d.storageKey)).catch(() => { throw new HttpError(404, 'The stored file is missing.'); });
  if (createHash('sha256').update(bytes).digest('hex') !== d.checksum) throw new HttpError(500, 'The stored file failed its integrity check.');
  await log('document.download', 'PatientDocument', id, { patientId: d.patientId });
  const ext = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg' }[d.mimeType] ?? 'bin';
  return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': d.mimeType, 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(d.title)}.${ext}` } });
});
