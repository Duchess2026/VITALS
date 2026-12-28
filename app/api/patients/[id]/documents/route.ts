import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DocumentType } from '@prisma/client';
import { z } from 'zod';
import { found, HttpError, route, text } from '@/lib/api';
import { requireChart } from '@/lib/care';
import { db } from '@/lib/db';
import { storageDir } from '@/lib/storage';

const MAX = 10 * 1024 * 1024;
const starts = (b: Buffer, ...bytes: number[]) => bytes.every((x, i) => b[i] === x);
/** The type is decided from the content, not from what the browser claims. */
const sniff = (b: Buffer) =>
  starts(b, 0x25, 0x50, 0x44, 0x46) ? 'application/pdf' : starts(b, 0x89, 0x50, 0x4e, 0x47) ? 'image/png' : starts(b, 0xff, 0xd8, 0xff) ? 'image/jpeg' : null;

export const POST = route('document.write', async ({ id, req, user, can, log }) => {
  if (can('chart.read')) await requireChart(user, id);
  if (Number(req.headers.get('content-length')) > MAX + 100_000) throw new HttpError(413, 'Files can be at most 10 MB.');
  const form = await req.formData().catch(() => { throw new HttpError(400, 'The upload was not readable.'); });
  const meta = z.object({ title: text(150), type: z.nativeEnum(DocumentType) }).parse({ title: form.get('title'), type: form.get('type') });
  const file = form.get('file');
  if (!(file instanceof File) || !file.size) throw new HttpError(400, 'Choose a file to upload.');
  if (file.size > MAX) throw new HttpError(413, 'Files can be at most 10 MB.');
  const bytes = Buffer.from(await file.arrayBuffer());
  const mimeType = sniff(bytes);
  if (!mimeType) throw new HttpError(400, 'Only PDF, PNG and JPEG files are accepted.');
  found(await db.patient.findUnique({ where: { id }, select: { id: true } }), 'Patient');
  const storageKey = randomUUID(), target = path.join(storageDir(), storageKey);
  await mkdir(storageDir(), { recursive: true });
  await writeFile(target, bytes, { flag: 'wx' });
  try {
    await db.$transaction(async tx => {
      const d = await tx.patientDocument.create({ data: { ...meta, patientId: id, storageKey, mimeType, sizeBytes: bytes.length, checksum: createHash('sha256').update(bytes).digest('hex'), uploadedById: user.id } });
      await log('document.upload', 'PatientDocument', d.id, { patientId: id }, tx);
    });
  } catch (e) { await rm(target, { force: true }); throw e; }
});
