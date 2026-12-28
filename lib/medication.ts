import { z } from 'zod';
import { money, optText, text } from './api';

export const medicationInput = z.object({ code: optText(30), genericName: text(120), brandName: optText(120), strength: optText(50), form: optText(50),
  unitPrice: money, reorderLevel: z.coerce.number().int().min(0).max(1_000_000), active: z.boolean().default(true) });
