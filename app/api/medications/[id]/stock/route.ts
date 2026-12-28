import { z } from 'zod';
import { found, HttpError, route, text } from '@/lib/api';
import { db } from '@/lib/db';

export const POST = route('inventory.write', async ({ id, user, body, log }) => {
  const b = await body(z.object({ delta: z.coerce.number().int().min(-1_000_000).max(1_000_000).refine(n => n !== 0, 'cannot be zero'), reason: text(200) }));
  await db.$transaction(async tx => {
    found(await tx.medication.findUnique({ where: { id } }), 'Medicine');
    const { count } = await tx.medication.updateMany({ where: { id, stockOnHand: { gte: -b.delta } }, data: { stockOnHand: { increment: b.delta } } });
    if (!count) throw new HttpError(409, 'This would make the stock negative.');
    await tx.stockMovement.create({ data: { ...b, medicationId: id, userId: user.id } });
    await log('medication.stock', 'Medication', id, b, tx);
  });
});
