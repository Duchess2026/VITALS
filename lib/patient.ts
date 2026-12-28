import { z } from 'zod';
import { dateStr, optText, text } from './api';
import { today } from './time';

export const patientInput = z.object({
  firstName: text(80), middleName: optText(80), lastName: text(80), suffix: optText(20),
  birthDate: dateStr.refine(s => s <= today() && s >= '1900-01-01', 'must be between 1900 and today').transform(s => new Date(s)),
  sexAtBirth: z.enum(['Female', 'Male', 'Not stated']),
  civilStatus: optText(30), bloodType: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']).nullish().or(z.literal('').transform(() => null)),
  phone: optText(40), email: z.string().trim().email().max(200).nullish().or(z.literal('').transform(() => null)), address: optText(400),
  philHealthNo: optText(30), emergencyContact: optText(200), departmentId: optText(40), messageConsent: z.boolean().optional(),
});
