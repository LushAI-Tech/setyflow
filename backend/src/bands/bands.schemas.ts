import { z } from 'zod';
import { text, uuid } from '../common/validation.js';
import { bandThemes } from '../db/schema.js';

const theme = z.enum(bandThemes, 'Pick one of the listed themes');

/** `theme` defaults to `any`, for a band that covers several themes. */
export const createBandSchema = z.object({
  name: text(100, 'Band name'),
  theme: theme.default('any'),
});
export type CreateBandDto = z.infer<typeof createBandSchema>;

/** Omit a field to keep it. */
export const updateBandSchema = z
  .object({ name: text(100, 'Band name').optional(), theme: theme.optional() })
  .refine((v) => v.name !== undefined || v.theme !== undefined, {
    message: 'Change the name or the theme',
  });
export type UpdateBandDto = z.infer<typeof updateBandSchema>;

/** `owner` is never assigned through the API (ownership transfer is a later feature). */
const assignableRole = z.enum(['admin', 'member']);

/** Someone by their id (picked from the suggestions) or by their email. */
export const addMemberSchema = z
  .object({
    userId: uuid.optional(),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.email('Enter a valid email address'))
      .optional(),
    role: assignableRole.default('member'),
  })
  .refine((v) => (v.userId === undefined) !== (v.email === undefined), {
    message: 'Pick a person or enter an email',
    path: ['email'],
  });
export type AddMemberDto = z.infer<typeof addMemberSchema>;

export const updateMemberSchema = z.object({ role: assignableRole });
export type UpdateMemberDto = z.infer<typeof updateMemberSchema>;
