import { z } from 'zod';
import {
  bpm,
  capo,
  clearable,
  durationSec,
  musicalKey,
  songLink,
  text,
  timeSignature,
  tuning,
  uuid,
} from '../common/validation.js';
import { songThemes } from '../db/schema.js';
import { creditsSchema } from '../writers/writers.schemas.js';

const fields = {
  title: text(200, 'Title'),
  artist: text(200, 'Artist'),
  key: musicalKey,
  bpm,
  timeSignature,
  durationSec,
  capo,
  tuning,
  /** What the song is about. */
  theme: z.enum(songThemes, 'Pick one of the listed themes'),
  /** Lyrics and chords in ChordPro. */
  chart: z.string().max(100_000, 'Chart is too long'),
  referenceUrl: z
    .url({ protocol: /^https?$/, error: 'Enter a valid http(s) link' })
    .max(2000),
  tags: z
    .array(text(40, 'Tag'))
    .max(20, 'At most 20 tags')
    .transform((tags) => [...new Set(tags)]),
  notes: z.string().max(10_000, 'Notes are too long'),
};

export const createSongSchema = z.object({
  /** Omit for your personal library. */
  bandId: uuid.optional(),
  title: fields.title,
  artist: fields.artist.optional(),
  key: fields.key.optional(),
  bpm: fields.bpm.optional(),
  timeSignature: fields.timeSignature.optional(),
  durationSec: fields.durationSec.optional(),
  capo: fields.capo.optional(),
  tuning: fields.tuning.optional(),
  theme: fields.theme.optional(),
  chart: fields.chart.optional(),
  referenceUrl: fields.referenceUrl.optional(),
  tags: fields.tags.optional(),
  notes: fields.notes.optional(),
  /** Authors / composers, in credit order. */
  writers: creditsSchema.optional(),
});
export type CreateSongDto = z.infer<typeof createSongSchema>;

/** Adds the song on a supported site's page. Omit `bandId` for your personal library. */
export const addSongFromLinkSchema = z.object({
  url: songLink,
  bandId: uuid.nullable().optional(),
});
export type AddSongFromLinkDto = z.infer<typeof addSongFromLinkSchema>;

/** Omit a field to keep it, `null` to clear it. `archived` archives or restores. */
export const updateSongSchema = z.object({
  title: fields.title.optional(),
  artist: clearable(fields.artist),
  key: clearable(fields.key),
  bpm: clearable(fields.bpm),
  timeSignature: clearable(fields.timeSignature),
  durationSec: clearable(fields.durationSec),
  capo: clearable(fields.capo),
  tuning: clearable(fields.tuning),
  theme: clearable(fields.theme),
  chart: clearable(fields.chart),
  referenceUrl: clearable(fields.referenceUrl),
  tags: fields.tags.optional(),
  notes: clearable(fields.notes),
  /** Replaces all credits; `[]` removes them. */
  writers: creditsSchema.optional(),
  archived: z.boolean().optional(),
});
export type UpdateSongDto = z.infer<typeof updateSongSchema>;

export const listSongsQuerySchema = z
  .object({
    /** Omit for your personal library. */
    bandId: uuid.optional(),
    /** `all`: your personal library and every band you're in, together. */
    library: z.literal('all').optional(),
    /** Matches title, artist or a writer's name, case-insensitive. */
    q: z.string().trim().max(100).optional(),
    archived: z.enum(['active', 'archived', 'all']).default('active'),
    /** Only songs credited to this writer. */
    writerId: uuid.optional(),
    /** Page size. Omit for every matching song. */
    limit: z.coerce.number().int().min(1).max(100).optional(),
    /** Songs to skip (with `limit`), in title order. */
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
  })
  .refine((query) => !(query.bandId && query.library), {
    message: 'Give either a band or library=all, not both',
    path: ['library'],
  });
export type ListSongsQuery = z.infer<typeof listSongsQuerySchema>;

/** Target library for a copy: a band you're in, or omitted / null for your personal library. */
export const copySongSchema = z.object({ bandId: uuid.nullable().optional() });
export type CopySongDto = z.infer<typeof copySongSchema>;
