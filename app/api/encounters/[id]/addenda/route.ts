import { z } from 'zod';
import { found, HttpError, route, text } from '@/lib/api';
import { db } from '@/lib/db';

export const POST = route('encounter.write', async ({ id, user, body, log }) => {
  const b = await body(z.object({ reason: text(300), text: text(10000) }));
  await db.$transaction(async tx => {
    const e = found(await tx.encounter.findUnique({ where: { id } }), 'Encounter');
    if (e.providerId !== user.id) throw new HttpError(403, 'Only the physician who signed this note can amend it.');
    if (!e.signedAt) throw new HttpError(409, 'Sign the note before adding an addendum.');
    await tx.addendum.create({ data: { ...b, encounterId: id, authorId: user.id } });
    await tx.encounter.update({ where: { id }, data: { status: 'AMENDED' } });
    await log('encounter.amend', 'Encounter', id, { patientId: e.patientId }, tx);
  });
});
