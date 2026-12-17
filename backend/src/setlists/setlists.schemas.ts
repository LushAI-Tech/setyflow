import { z } from 'zod';
import {
  bpm,
  capo,
  clearable,
  durationSec,
  musicalKey,
  text,
  tuning,
  uuid,
} from '../common/validation.js';

/* ---------------- setlists ---------------- */

const setlistFields = {
  name: text(200, 'Name'),
  /** `YYYY-MM-DD` */
  eventDate: z.iso.date('Pick a date (YYYY-MM-DD)'),
  venue: text(200, 'Venue'),
  targetDurationSec: durationSec,
  status: z.enum(['draft', 'ready', 'performed']),
  notes: z.string().max(10_000, 'Notes are too long'),
};

export const createSetlistSchema = z.object({
  /** Omit for a personal setlist. */
  bandId: uuid.optional(),
  name: setlistFields.name,
  eventDate: setlistFields.eventDate,
  venue: setlistFields.venue.optional(),
  targetDurationSec: setlistFields.targetDurationSec.optional(),
  status: setlistFields.status.optional(),
  notes: setlistFields.notes.optional(),
});
export type CreateSetlistDto = z.infer<typeof createSetlistSchema>;

export const updateSetlistSchema = z.object({
  name: setlistFields.name.optional(),
  /** Can be changed, not cleared. Older setlists may still have none. */
  eventDate: setlistFields.eventDate.optional(),
  venue: clearable(setlistFields.venue),
  targetDurationSec: clearable(setlistFields.targetDurationSec),
  status: setlistFields.status.optional(),
  notes: clearable(setlistFields.notes),
});
export type UpdateSetlistDto = z.infer<typeof updateSetlistSchema>;

export const duplicateSetlistSchema = z.object({
  /** Defaults to the original's, with "(copy)" added. */
  name: setlistFields.name.optional(),
  /** The new show's date. The original's is never copied. */
  eventDate: setlistFields.eventDate,
});
export type DuplicateSetlistDto = z.infer<typeof duplicateSetlistSchema>;

/* ---------------- items ---------------- */

export const itemTypes = [
  'song',
  'break',
  'set_divider',
  'encore',
  'note',
] as const;
export type ItemType = (typeof itemTypes)[number];

const itemFields = {
  title: text(200, 'Title'),
  key: musicalKey,
  bpm,
  durationSec,
  capo,
  tuning,
  leadVocal: text(100, 'Lead vocal'),
  notes: z.string().max(10_000, 'Notes are too long'),
  transition: z.enum(['stop', 'segue', 'pause']),
  liveStatus: z.enum(['planned', 'played', 'skipped']),
};

/** Fields that only make sense on a song (performed key, tempo…). */
export const SONG_ONLY_FIELDS = [
  'key',
  'bpm',
  'capo',
  'tuning',
  'leadVocal',
] as const;
/** Item types whose `durationSec` counts toward the set length. */
export const TIMED_TYPES: ItemType[] = ['song', 'break'];

export const createItemSchema = z
  .object({
    type: z.enum(itemTypes),
    /** A song from the setlist owner's library. */
    songId: uuid.optional(),
    /**
     * A published catalog song: the library's copy of it is used, made first
     * if the library has none. Needs access to the library, not just the setlist.
     */
    catalogSongId: uuid.optional(),
    /** Divider/break/note text, or a one-off song not in the library. */
    title: itemFields.title.optional(),
    key: itemFields.key.optional(),
    bpm: itemFields.bpm.optional(),
    durationSec: itemFields.durationSec.optional(),
    capo: itemFields.capo.optional(),
    tuning: itemFields.tuning.optional(),
    leadVocal: itemFields.leadVocal.optional(),
    notes: itemFields.notes.optional(),
    transition: itemFields.transition.optional(),
    /** Where to insert (0 = top). Omit to append. */
    position: z.number().int().min(0).optional(),
  })
  .superRefine((item, ctx) => {
    if (item.type === 'song') {
      if (!item.songId && !item.catalogSongId && !item.title) {
        ctx.addIssue({
          code: 'custom',
          path: ['songId'],
          message: 'Pick a song or enter a title',
        });
      }
      if (item.songId && item.catalogSongId) {
        ctx.addIssue({
          code: 'custom',
          path: ['catalogSongId'],
          message: 'Pick a library song or a catalog song, not both',
        });
      }
      return;
    }
    for (const field of ['songId', 'catalogSongId'] as const) {
      if (item[field]) {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: 'Only song items can reference a song',
        });
      }
    }
    for (const field of SONG_ONLY_FIELDS) {
      if (item[field] !== undefined) {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: `Only song items have ${field}`,
        });
      }
    }
    if (item.durationSec !== undefined && !TIMED_TYPES.includes(item.type)) {
      ctx.addIssue({
        code: 'custom',
        path: ['durationSec'],
        message: 'Only songs and breaks have a duration',
      });
    }
  });
export type CreateItemDto = z.infer<typeof createItemSchema>;

/** Omit a field to keep it, `null` to clear it. Type and song can't change (remove and re-add). */
export const updateItemSchema = z.object({
  title: clearable(itemFields.title),
  key: clearable(itemFields.key),
  bpm: clearable(itemFields.bpm),
  durationSec: clearable(itemFields.durationSec),
  capo: clearable(itemFields.capo),
  tuning: clearable(itemFields.tuning),
  leadVocal: clearable(itemFields.leadVocal),
  notes: clearable(itemFields.notes),
  transition: itemFields.transition.optional(),
  liveStatus: itemFields.liveStatus.optional(),
});
export type UpdateItemDto = z.infer<typeof updateItemSchema>;

export const reorderItemsSchema = z.object({
  /** Every item id of the setlist, in the new order. */
  itemIds: z.array(uuid).max(1000),
});
export type ReorderItemsDto = z.infer<typeof reorderItemsSchema>;

export const librarySearchSchema = z.object({
  q: z.string().trim().max(100).optional(),
});
export type LibrarySearchQuery = z.infer<typeof librarySearchSchema>;

/* ---------------- shares ---------------- */

const shareRole = z.enum(['editor', 'viewer']);

export const createShareSchema = z
  .object({
    /** Share with one person: their id (picked from the suggestions)… */
    userId: uuid.optional(),
    /** …or their account's email… */
    email: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.email('Enter a valid email address'))
      .optional(),
    /** …or with a whole band you belong to. */
    bandId: uuid.optional(),
    role: shareRole.default('viewer'),
  })
  .refine((s) => [s.userId, s.email, s.bandId].filter(Boolean).length === 1, {
    message: 'Share with either one person or a band',
    path: ['email'],
  });
export type CreateShareDto = z.infer<typeof createShareSchema>;

export const updateShareSchema = z.object({ role: shareRole });
export type UpdateShareDto = z.infer<typeof updateShareSchema>;

/** What a band's plain members may do with one of its setlists; `none` hides it. */
const memberAccess = z.enum(['editor', 'viewer', 'none']);

export const updateMemberAccessSchema = z.object({ memberAccess });
export type UpdateMemberAccessDto = z.infer<typeof updateMemberAccessSchema>;

/** One member's own access; `null` goes back to the setlist's default. */
export const setMemberAccessSchema = z.object({
  access: memberAccess.nullable(),
});
export type SetMemberAccessDto = z.infer<typeof setMemberAccessSchema>;

/** Turn on "Sync to conductor", or hand conducting over. Omit to conduct yourself. */
export const startLiveSyncSchema = z.object({
  conductorUserId: uuid.optional(),
});
export type StartLiveSyncDto = z.infer<typeof startLiveSyncSchema>;

/** The item the conductor moves everyone to. */
export const livePositionSchema = z.object({ itemId: uuid });
export type LivePositionDto = z.infer<typeof livePositionSchema>;
