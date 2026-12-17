import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { isNotNull } from 'drizzle-orm';
import { catalogSongs } from '../db/schema.js';
import type { Database } from '../db/types.js';
import { WritersService } from '../writers/writers.service.js';
import {
  type PublicDomainCollection,
  publicDomainCollections,
  type PublicDomainSong,
} from './public-domain/public-domain-song.js';
import bundled from './public-domain/songs.json' with { type: 'json' };

const SONGS = bundled as PublicDomainSong[];

export interface CollectionStatus {
  collection: PublicDomainCollection;
  total: number;
  /** In the catalog already, whatever their status. */
  imported: number;
}

/**
 * Adds the public-domain songs that ship with the app (words, and chords where
 * the source has them) to the catalog, as drafts for an admin to review.
 */
@Injectable()
export class CatalogImportService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    private readonly writers: WritersService,
  ) {}

  async collections(): Promise<CollectionStatus[]> {
    const imported = await this.importedRefs();
    return publicDomainCollections.map((collection) => {
      const songs = SONGS.filter((s) => s.collection === collection);
      return {
        collection,
        total: songs.length,
        imported: songs.filter((s) => imported.has(s.ref)).length,
      };
    });
  }

  /** All or nothing: a failure leaves the catalog as it was. */
  async run(
    userId: string,
    collection: PublicDomainCollection,
  ): Promise<{ created: number; skipped: number }> {
    const songs = SONGS.filter((s) => s.collection === collection);
    const imported = await this.importedRefs();
    let created = 0;
    await this.db.transaction(async (tx) => {
      for (const song of songs) {
        if (imported.has(song.ref)) continue;
        const [row] = await tx
          .insert(catalogSongs)
          .values({
            title: song.title,
            year: song.year,
            key: song.key,
            timeSignature: song.timeSignature,
            theme: 'christian',
            referenceUrl: song.referenceUrl,
            publicDomain: true,
            chart: song.chart,
            status: 'draft',
            source: 'import',
            sourceRef: song.ref,
            reviewNote: song.note,
            createdBy: userId,
          })
          // Another admin may be importing the same songs right now.
          .onConflictDoNothing()
          .returning({ id: catalogSongs.id });
        if (!row) continue;
        if (song.writers.length)
          await this.writers.setCatalogCredits(
            tx,
            row.id,
            userId,
            song.writers,
          );
        created++;
      }
    });
    return { created, skipped: songs.length - created };
  }

  private async importedRefs(): Promise<Set<string | null>> {
    const rows = await this.db
      .select({ ref: catalogSongs.sourceRef })
      .from(catalogSongs)
      .where(isNotNull(catalogSongs.sourceRef));
    return new Set(rows.map((r) => r.ref));
  }
}
