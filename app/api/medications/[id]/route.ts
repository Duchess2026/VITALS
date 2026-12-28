import { route } from '@/lib/api';
import { db } from '@/lib/db';
import { medicationInput } from '@/lib/medication';

export const PATCH = route('inventory.write', async ({ id, body, log }) => {
  const data = await body(medicationInput);
  await db.$transaction(async tx => {
    await tx.medication.update({ where: { id }, data });
    await log('medication.update', 'Medication', id, undefined, tx);
  });
});
