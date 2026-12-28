import { z } from 'zod';
import { optText, route, text } from '@/lib/api';
import { requireChart } from '@/lib/care';
import { db } from '@/lib/db';

export const POST = route('allergy.write', async ({ id, user, body, log }) => {
  const b = await body(z.object({ substance: text(100), reaction: optText(200), severity: z.enum(['Mild', 'Moderate', 'Severe', 'Unknown']) }));
  await requireChart(user, id);
  await db.$transaction(async tx => {
    const a = await tx.allergy.create({ data: { ...b, patientId: id, recordedById: user.id } });
    await log('allergy.create', 'Allergy', a.id, { patientId: id }, tx);
  });
});
