import { z } from 'zod';
import { found, HttpError, optText, route, text } from '@/lib/api';
import { db } from '@/lib/db';
import { editable } from '@/lib/encounter';

export const POST = route('encounter.write', async ({ id, user, body, log }) => {
  const b = await body(z.object({ serviceId: text(40), notes: optText(500) }));
  await db.$transaction(async tx => {
    const e = await editable(tx, id, user.id);
    const s = found(await tx.service.findFirst({ where: { id: b.serviceId, active: true } }), 'Test');
    if (s.category !== 'LABORATORY' && s.category !== 'IMAGING') throw new HttpError(400, 'Choose a laboratory or imaging test.');
    const o = await tx.clinicalOrder.create({ data: { encounterId: id, serviceId: s.id, type: s.category, description: s.name, notes: b.notes, signedById: user.id } });
    await log('order.create', 'ClinicalOrder', o.id, { patientId: e.patientId }, tx);
  });
});
