import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod/v4';
import {
  type CatalogCandidate,
  CatalogNormalizer,
  type NormalizedEntry,
} from './song-source.js';

const MODEL = 'claude-opus-5-5';

const outputSchema = z.object({
  songs: z.array(
    z.object({
      musicbrainzId: z
        .string()
        .describe('The musicbrainzId of the chosen candidate, copied exactly'),
      title: z.string().describe('The song title, cleaned'),
      originalArtist: z.string().nullable(),
      year: z.number().int().nullable(),
      writers: z.array(
        z.object({
          name: z.string(),
          role: z.enum(['words_and_music', 'words', 'music']),
        }),
      ),
      note: z
        .string()
        .nullable()
        .describe('One short sentence for the human reviewer, or null'),
    }),
  ),
});

const SYSTEM = `You prepare entries for a shared catalog of well-known songs that musicians add to their setlists. An admin reviews every entry you return before anyone sees it.

You receive a search query and candidate recordings from MusicBrainz. Return one entry per distinct song worth adding:
- Skip candidates that are not a distinct song: live, remix, karaoke, instrumental-only, demo or medley versions, spoken word, and duplicates of a song already returned. When duplicates disagree, keep the original recording (usually the earliest).
- Clean the title: remove version tags such as "(Live)", "(Remastered 2011)" or "- Radio Edit", and fix obvious capitalisation. Keep the title otherwise as given.
- originalArtist is the artist of the chosen candidate. For traditional songs or hymns with no single original artist, use null.
- writers: keep the candidate's writers and roles. You may merge one person listed twice. Use the name "Traditional" with role words_and_music only when the song is clearly traditional and no writers are listed.
- Use only facts present in the input. Never invent writers, years, keys, tempos or lyrics. When something looks doubtful (conflicting years, a cover listed as the original, missing writers), say so in note; otherwise note is null.
- musicbrainzId must be copied exactly from the chosen candidate.`;

/** Cleans MusicBrainz candidates with Claude, returning reviewable drafts. */
@Injectable()
export class ClaudeCatalogNormalizer extends CatalogNormalizer {
  private client: Anthropic | undefined;
  private readonly hasCredentials: boolean;

  constructor(config: ConfigService) {
    super();
    // The SDK also reads an `ant auth login` profile; ANTHROPIC_PROFILE opts into that here.
    this.hasCredentials = [
      'ANTHROPIC_API_KEY',
      'ANTHROPIC_AUTH_TOKEN',
      'ANTHROPIC_PROFILE',
    ].some((name) => !!config.get<string>(name));
  }

  get configured(): boolean {
    return this.hasCredentials;
  }

  async normalize(
    query: string,
    candidates: CatalogCandidate[],
  ): Promise<NormalizedEntry[]> {
    if (!candidates.length) return [];
    this.client ??= new Anthropic();
    const response = await this.client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: {
        effort: 'low',
        format: betaZodOutputFormat(outputSchema),
      },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: JSON.stringify({ query, candidates }, null, 1),
        },
      ],
    });
    if (response.stop_reason === 'refusal')
      throw new Error('Claude declined to process these results');
    if (response.stop_reason === 'max_tokens')
      throw new Error('Too many results to process at once; lower the limit');
    if (!response.parsed_output)
      throw new Error("Claude's answer did not match the expected format");
    return response.parsed_output.songs;
  }
}
