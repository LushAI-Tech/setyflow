import { z } from 'zod';
import {
  bpm,
  clearable,
  durationSec,
  musicalKey,
  songLink,
  text,
  timeSignature,
  uuid,
} from '../common/validation.js';
import { songThemes } from '../db/schema.js';
import { creditsSchema } from '../writers/writers.schemas.js';
import { publicDomainCollections } from './public-domain/public-domain-song.js';

const year = z
  .number()
  .int('Year must be a whole number')
  .min(1000, 'Year must be after 1000')
  .max(2100, 'Year must be before 2100');

const referenceUrl = z
  .url({ protocol: /^https?$/, error: 'Enter a valid http(s) link' })
  .max(2000);

const chart = z.string().max(100_000, 'Chart is too long');

/** Search the published catalog (every signed-in user). */
export const searchCatalogSchema = z.object({
  q: z.string().trim().max(100).optional(),
  /** Only songs with this theme. */
  theme: z.enum(songThemes, 'Pick one of the listed themes').optional(),
});
export type SearchCatalogQuery = z.infer<typeof searchCatalogSchema>;

/** Add a catalog song to a library: a band you're in, or omitted / null for your own. */
export const addFromCatalogSchema = z.object({
  bandId: uuid.nullable().optional(),
});
export type AddFromCatalogDto = z.infer<typeof addFromCatalogSchema>;

export const catalogStatusSchema = z.enum(['draft', 'published', 'rejected']);

/** `newest` and `oldest` go by when a song was published (or last moved between tabs). */
export const catalogSortSchema = z.enum([
  'newest',
  'oldest',
  'title',
  'title_desc',
  'artist',
  'updated',
]);
export type CatalogSort = z.infer<typeof catalogSortSchema>;

export const adminListCatalogSchema = z.object({
  status: catalogStatusSchema.default('published'),
  q: z.string().trim().max(100).optional(),
  /** Omit for newest first on published songs, by title on the others. */
  sort: catalogSortSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});
export type AdminListCatalogQuery = z.infer<typeof adminListCatalogSchema>;

/** A chart is only allowed on a public-domain song. */
const chartNeedsPublicDomain = (v: {
  chart?: string | null;
  publicDomain?: boolean;
}) => !v.chart || v.publicDomain === true;
const chartError = {
  message: 'chart: Only public-domain songs can include lyrics and chords',
  path: ['chart'],
};

export const createCatalogSongSchema = z
  .object({
    title: text(200, 'Title'),
    originalArtist: text(200, 'Original artist').optional(),
    year: year.optional(),
    key: musicalKey.optional(),
    bpm: bpm.optional(),
    timeSignature: timeSignature.optional(),
    theme: z.enum(songThemes, 'Pick one of the listed themes').optional(),
    durationSec: durationSec.optional(),
    referenceUrl: referenceUrl.optional(),
    publicDomain: z.boolean().default(false),
    chart: chart.optional(),
    writers: creditsSchema.optional(),
    /** Publish even if a song with this title and artist is already published. */
    allowDuplicate: z.boolean().default(false),
  })
  .refine(chartNeedsPublicDomain, chartError);
export type CreateCatalogSongDto = z.infer<typeof createCatalogSongSchema>;

/** Adds the song on a supported site's page. Its lyrics come along only if it's public domain. */
export const catalogFromLinkSchema = z.object({
  url: songLink,
  publicDomain: z.boolean().default(false),
});
export type CatalogFromLinkDto = z.infer<typeof catalogFromLinkSchema>;

/** Omit a field to keep it, `null` to clear it. `status` publishes or rejects. */
export const updateCatalogSongSchema = z.object({
  title: text(200, 'Title').optional(),
  originalArtist: clearable(text(200, 'Original artist')),
  year: clearable(year),
  key: clearable(musicalKey),
  bpm: clearable(bpm),
  timeSignature: clearable(timeSignature),
  theme: clearable(z.enum(songThemes, 'Pick one of the listed themes')),
  durationSec: clearable(durationSec),
  referenceUrl: clearable(referenceUrl),
  publicDomain: z.boolean().optional(),
  chart: clearable(chart),
  writers: creditsSchema.optional(),
  status: catalogStatusSchema.optional(),
  allowDuplicate: z.boolean().default(false),
});
export type UpdateCatalogSongDto = z.infer<typeof updateCatalogSongSchema>;

export const startImportSchema = z.object({
  collection: z.enum(publicDomainCollections),
});
export type StartImportDto = z.infer<typeof startImportSchema>;
