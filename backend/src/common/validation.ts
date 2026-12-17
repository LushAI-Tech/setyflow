import { z } from 'zod';
import { MUSICAL_KEY_PATTERN, TIME_SIGNATURE_PATTERN } from '../db/schema.js';

/**
 * Zod fields shared by songs and setlist items. They mirror the database
 * CHECK constraints (same patterns and ranges), so bad input is a 400 with a
 * clear message instead of a constraint error.
 */

export const uuid = z.uuid('Must be a valid id');

const trimmed = (max: number, label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} can't be empty`)
    .max(max, `${label} must be at most ${max} characters`);

export const text = trimmed;

export const musicalKey = z
  .string()
  .trim()
  .regex(
    new RegExp(MUSICAL_KEY_PATTERN),
    'Key must look like C, F#, Bb, Am or C#m',
  );

export const bpm = z
  .number()
  .int('BPM must be a whole number')
  .min(20, 'BPM must be at least 20')
  .max(400, 'BPM must be at most 400');

export const durationSec = z
  .number()
  .int('Duration must be whole seconds')
  .min(0, "Duration can't be negative")
  .max(24 * 60 * 60, 'Duration must be under 24 hours');

export const capo = z
  .number()
  .int('Capo must be a whole fret')
  .min(0)
  .max(12, 'Capo must be 0 to 12');

export const timeSignature = z
  .string()
  .trim()
  .regex(
    new RegExp(TIME_SIGNATURE_PATTERN),
    'Time signature must look like 4/4 or 6/8',
  );

export const tuning = trimmed(50, 'Tuning');

/** For PATCH bodies: field may be omitted (keep), null (clear) or a value (set). */
export const clearable = <T extends z.ZodType>(schema: T) =>
  schema.nullable().optional();

/** A link to a song's page, for adding the song from it. */
export const songLink = z
  .url({ protocol: /^https?$/, error: 'Enter a valid http(s) link' })
  .max(2000);
