import { z } from 'zod';
import { found, route, text } from '@/lib/api';
import { requireChart } from '@/lib/care';
import { db } from '@/lib/db';

/** Retires an allergy. The row and the reason are kept. */
export const DELETE = route('allergy.write', async ({ id, user, body, log }) => {
  const { reason } = await body(z.object({ reason: text(300) }));
  await requireChart(user, found(await db.allergy.findUnique({ where: { id } }), 'Allergy').patientId);
  await db.$transaction(async tx => {
    await tx.allergy.update({ where: { id, active: true }, data: { active: false } });
    await log('allergy.retire', 'Allergy', id, { reason }, tx);
  });
});
