import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { desc, eq, inArray } from 'drizzle-orm';
import { isUniqueViolation } from '../db/errors.js';
import { catalogImports, catalogSongs } from '../db/schema.js';
import type { CatalogImport, Database } from '../db/types.js';
import { WritersService } from '../writers/writers.service.js';
import type { StartImportDto } from './catalog.schemas.js';
import { CatalogNormalizer, SongSource } from './song-source.js';

/**
 * Runs imports in the background inside this process: MusicBrainz lookup,
 * Claude clean-up, then drafts for an admin to review. One import at a time.
 */
@Injectable()
export class CatalogImportService implements OnModuleInit {
  private readonly logger = new Logger(CatalogImportService.name);
  /** The import running in this process, for tests and shutdown. */
  running: Promise<void> | undefined;

  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly source: SongSource,
    private readonly normalizer: CatalogNormalizer,
    private readonly writers: WritersService,
  ) {}

  /** An import left `running` by a restart can't finish: mark it failed. */
  async onModuleInit() {
    try {
      await this.db
        .update(catalogImports)
        .set({
          status: 'failed',
          error: 'Interrupted by a server restart',
          finishedAt: new Date(),
        })
        .where(eq(catalogImports.status, 'running'));
    } catch (error) {
      // Don't stop the whole app over this (e.g. before the catalog migration ran).
      this.logger.warn(
        `Could not reset interrupted imports: ${(error as Error).message}`,
      );
    }
  }

  get configured(): boolean {
    return this.source.configured && this.normalizer.configured;
  }

  async start(userId: string, dto: StartImportDto): Promise<CatalogImport> {
    if (!this.configured) {
      throw new ServiceUnavailableException(
        'Importer not configured: set MUSICBRAINZ_USER_AGENT and ANTHROPIC_API_KEY',
      );
    }
    let row: CatalogImport;
    try {
      [row] = await this.db
        .insert(catalogImports)
        .values({ query: dto.query, limit: dto.limit, startedBy: userId })
        .returning();
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('An import is already running');
      }
      throw error;
    }
    this.running = this.run(row).finally(() => (this.running = undefined));
    return row;
  }

  list(): Promise<CatalogImport[]> {
    return this.db
      .select()
      .from(catalogImports)
      .orderBy(desc(catalogImports.startedAt))
      .limit(20);
  }

  async get(id: string): Promise<CatalogImport> {
    const [row] = await this.db
      .select()
      .from(catalogImports)
      .where(eq(catalogImports.id, id));
    if (!row) throw new NotFoundException('Import not found');
    return row;
  }

  private async run(job: CatalogImport): Promise<void> {
    try {
      const candidates = await this.source.search(job.query, job.limit);
      await this.progress(job.id, { found: candidates.length });

      const entries = await this.normalizer.normalize(job.query, candidates);
      // Only ids the source actually returned: the model must not invent one.
      const offered = new Map(candidates.map((c) => [c.musicbrainzId, c]));
      const valid = entries.filter((e) => offered.has(e.musicbrainzId));
      const ids = [...new Set(valid.map((e) => e.musicbrainzId))];
      const existing = new Set(
        ids.length
          ? (
              await this.db
                .select({ id: catalogSongs.musicbrainzId })
                .from(catalogSongs)
                .where(inArray(catalogSongs.musicbrainzId, ids))
            ).map((r) => r.id)
          : [],
      );

      let created = 0;
      const seen = new Set<string>();
      for (const entry of valid) {
        if (existing.has(entry.musicbrainzId) || seen.has(entry.musicbrainzId))
          continue;
        seen.add(entry.musicbrainzId);
        const source = offered.get(entry.musicbrainzId)!;
        await this.db.transaction(async (tx) => {
          const [row] = await tx
            .insert(catalogSongs)
            .values({
              title: entry.title.trim().slice(0, 200) || source.title,
              originalArtist:
                entry.originalArtist?.trim().slice(0, 200) || null,
              year:
                entry.year && entry.year >= 1000 && entry.year <= 2100
                  ? entry.year
                  : null,
              durationSec: source.durationSec,
              referenceUrl: `https://musicbrainz.org/recording/${entry.musicbrainzId}`,
              status: 'draft',
              source: 'import',
              musicbrainzId: entry.musicbrainzId,
              importId: job.id,
              reviewNote: entry.note?.trim() || null,
              createdBy: job.startedBy,
            })
            .onConflictDoNothing()
            .returning({ id: catalogSongs.id });
          if (!row) return;
          const credits = entry.writers
            .filter((w) => w.name.trim())
            .slice(0, 20)
            .map((w) => ({ name: w.name.slice(0, 200), role: w.role }));
          if (credits.length && job.startedBy)
            await this.writers.setCatalogCredits(
              tx,
              row.id,
              job.startedBy,
              credits,
            );
          created++;
        });
      }
      await this.progress(job.id, {
        status: 'done',
        created,
        skipped: candidates.length - created,
        finishedAt: new Date(),
      });
    } catch (error) {
      const message = (error as Error).message || 'Import failed';
      this.logger.error(`Import ${job.id} failed: ${message}`);
      await this.progress(job.id, {
        status: 'failed',
        error: message.slice(0, 500),
        finishedAt: new Date(),
      });
    }
  }

  private async progress(
    id: string,
    changes: Partial<typeof catalogImports.$inferInsert>,
  ) {
    await this.db
      .update(catalogImports)
      .set(changes)
      .where(eq(catalogImports.id, id));
  }
}
