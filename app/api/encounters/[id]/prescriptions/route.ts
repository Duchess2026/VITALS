import { z } from 'zod';
import { found, HttpError, optText, route, text } from '@/lib/api';
import { db } from '@/lib/db';
import { editable } from '@/lib/encounter';

export const POST = route('encounter.write', async ({ id, user, body, log }) => {
  const b = await body(z.object({ medicationId: text(40), dose: text(100), route: text(50), frequency: text(100), duration: optText(100),
    quantity: z.coerce.number().int().min(1).max(10000), instructions: optText(500), allergyOverride: optText(300) }));
  await db.$transaction(async tx => {
    const e = await editable(tx, id, user.id);
    const m = found(await tx.medication.findFirst({ where: { id: b.medicationId, active: true } }), 'Medicine');
    // Name match only. It does not detect cross-reactivity between related medicines.
    const names = [m.genericName, m.brandName].filter(Boolean).map(s => s!.toLowerCase());
    const hits = (await tx.allergy.findMany({ where: { patientId: e.patientId, active: true } }))
      .filter(a => names.some(n => n.includes(a.substance.toLowerCase()) || a.substance.toLowerCase().includes(n)));
    if (hits.length && !b.allergyOverride)
      throw new HttpError(409, `Allergy alert: ${hits.map(h => `${h.substance}${h.reaction ? ` (${h.reaction})` : ''}`).join(', ')}. Enter a reason to prescribe anyway.`, { allergy: true });
    const p = await tx.prescription.create({ data: { ...b, allergyOverride: hits.length ? b.allergyOverride : null, encounterId: id } });
    await log('prescription.create', 'Prescription', p.id, { patientId: e.patientId, allergyOverride: hits.length > 0 }, tx);
  });
});
