import { z } from 'zod';

/** What you can change about yourself. Email and password have their own flows. */
export const updateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Display name is required')
    .max(100, 'Display name must be at most 100 characters'),
});
export type UpdateProfileDto = z.infer<typeof updateProfileSchema>;
