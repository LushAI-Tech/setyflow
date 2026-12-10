import { z } from 'zod';
import { text, uuid } from '../common/validation.js';

export const writerName = text(200, 'Writer name');
export const writerRole = z.enum(['words_and_music', 'words', 'music']);

export const createWriterSchema = z.object({ name: writerName });
export type CreateWriterDto = z.infer<typeof createWriterSchema>;

export const searchWritersSchema = z.object({
  q: z.string().trim().max(100).optional(),
});
export type SearchWritersQuery = z.infer<typeof searchWritersSchema>;

/** One credit on a song: an existing writer by id, or a name to find or create. */
export const creditSchema = z.union([
  z.object({ writerId: uuid, role: writerRole.default('words_and_music') }),
  z.object({ name: writerName, role: writerRole.default('words_and_music') }),
]);
export type CreditInput = z.infer<typeof creditSchema>;

/** A song's full credit list, in order. */
export const creditsSchema = z
  .array(creditSchema)
  .max(20, 'At most 20 writers');
