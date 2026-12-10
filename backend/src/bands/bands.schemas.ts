import { z } from 'zod';
import { text } from '../common/validation.js';

export const createBandSchema = z.object({ name: text(100, 'Band name') });
export type CreateBandDto = z.infer<typeof createBandSchema>;

export const updateBandSchema = z.object({ name: text(100, 'Band name') });
export type UpdateBandDto = z.infer<typeof updateBandSchema>;

/** `owner` is never assigned through the API (ownership transfer is a later feature). */
const assignableRole = z.enum(['admin', 'member']);

export const addMemberSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email('Enter a valid email address')),
  role: assignableRole.default('member'),
});
export type AddMemberDto = z.infer<typeof addMemberSchema>;

export const updateMemberSchema = z.object({ role: assignableRole });
export type UpdateMemberDto = z.infer<typeof updateMemberSchema>;
