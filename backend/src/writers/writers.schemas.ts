import { z } from 'zod';
import { clearable, text, uuid } from '../common/validation.js';

export const writerName = text(200, 'Writer name');
export const writerRole = z.enum(['words_and_music', 'words', 'music']);

export const createWriterSchema = z.object({ name: writerName });
export type CreateWriterDto = z.infer<typeof createWriterSchema>;

export const searchWritersSchema = z.object({
  q: z.string().trim().max(100).optional(),
});
export type SearchWritersQuery = z.infer<typeof searchWritersSchema>;

export const listWritersSchema = searchWritersSchema.extend({
  limit: z.coerce.number().int().min(1).max(100).default(60),
  /** Writers to skip, in name order. */
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});
export type ListWritersQuery = z.infer<typeof listWritersSchema>;

/** Admins see every writer, or only the verified ones, or those no song credits. */
export const adminListWritersSchema = listWritersSchema.extend({
  filter: z.enum(['all', 'verified', 'unused']).default('all'),
});
export type AdminListWritersQuery = z.infer<typeof adminListWritersSchema>;

export const mergeWriterSchema = z.object({
  /** The writer to keep. */
  intoId: uuid,
});
export type MergeWriterDto = z.infer<typeof mergeWriterSchema>;

const lifeYear = (label: string) =>
  z
    .number()
    .int(`${label} must be a whole number`)
    .min(1, `${label} must be 1 or later`)
    .max(2100, `${label} must be before 2100`);

/** Admin edit of a writer. Omit a field to keep it, `null` to clear it. */
export const updateWriterSchema = z.object({
  name: writerName.optional(),
  verified: z.boolean().optional(),
  bio: clearable(text(5000, 'Bio')),
  bornYear: clearable(lifeYear('Birth year')),
  diedYear: clearable(lifeYear('Death year')),
  origin: clearable(text(200, 'Origin')),
  websiteUrl: clearable(
    z
      .url({ protocol: /^https?$/, error: 'Enter a valid http(s) link' })
      .max(2000),
  ),
});
export type UpdateWriterDto = z.infer<typeof updateWriterSchema>;

/** One credit on a song: yourself, the song's band, an existing writer by id, or a name to find or create. */
export const creditSchema = z.union([
  z.object({
    band: z.literal(true),
    role: writerRole.default('words_and_music'),
  }),
  z.object({
    me: z.literal(true),
    role: writerRole.default('words_and_music'),
  }),
  z.object({ writerId: uuid, role: writerRole.default('words_and_music') }),
  z.object({ name: writerName, role: writerRole.default('words_and_music') }),
]);
export type CreditInput = z.infer<typeof creditSchema>;

/** A song's full credit list, in order. */
export const creditsSchema = z
  .array(creditSchema)
  .max(20, 'At most 20 writers');
