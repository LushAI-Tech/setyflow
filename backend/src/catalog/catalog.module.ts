import { Module } from '@nestjs/common';
import { AdminGuard } from '../auth/admin.guard.js';
import { BandsModule } from '../bands/bands.module.js';
import { SongLinksModule } from '../song-links/song-links.module.js';
import { WritersModule } from '../writers/writers.module.js';
import { AdminCatalogController } from './admin-catalog.controller.js';
import { CatalogImportService } from './catalog-import.service.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';

@Module({
  imports: [BandsModule, SongLinksModule, WritersModule],
  controllers: [CatalogController, AdminCatalogController],
  providers: [CatalogService, CatalogImportService, AdminGuard],
  exports: [CatalogService],
})
export class CatalogModule {}
