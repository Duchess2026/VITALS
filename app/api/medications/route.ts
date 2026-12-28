import { route } from '@/lib/api';
import { db } from '@/lib/db';
import { medicationInput } from '@/lib/medication';

export const GET = route('inventory.write', async () => ({ medications: await db.medication.findMany({ orderBy: [{ active: 'desc' }, { genericName: 'asc' }] }) }));

export const POST = route('inventory.write', async ({ body, log }) => {
  const data = await body(medicationInput);
  await db.$transaction(async tx => {
    const m = await tx.medication.create({ data });
    await log('medication.create', 'Medication', m.id, undefined, tx);
  });
});
