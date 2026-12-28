import { ServiceCategory } from '@prisma/client';
import { z } from 'zod';
import { money, optText, text } from './api';

export const departmentInput = z.object({ name: text(100), code: text(10).transform(s => s.toUpperCase()), isClinical: z.boolean(), active: z.boolean() });
export const serviceInput = z.object({ name: text(150), code: text(20).transform(s => s.toUpperCase()), category: z.nativeEnum(ServiceCategory), price: money, departmentId: optText(40), active: z.boolean() });
