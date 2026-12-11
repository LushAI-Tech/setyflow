import { Module } from '@nestjs/common';
import { AdminGuard } from '../auth/admin.guard.js';
import { BandsModule } from '../bands/bands.module.js';
import { WritersModule } from '../writers/writers.module.js';
import { AdminCatalogController } from './admin-catalog.controller.js';
import { CatalogImportService } from './catalog-import.service.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';
import { ClaudeCatalogNormalizer } from './claude.normalizer.js';
import { MusicBrainzSource } from './musicbrainz.source.js';
import { CatalogNormalizer, SongSource } from './song-source.js';

@Module({
  imports: [BandsModule, WritersModule],
  controllers: [CatalogController, AdminCatalogController],
  providers: [
    CatalogService,
    CatalogImportService,
    AdminGuard,
    { provide: SongSource, useClass: MusicBrainzSource },
    { provide: CatalogNormalizer, useClass: ClaudeCatalogNormalizer },
  ],
  exports: [CatalogService],
})
export class CatalogModule {}
