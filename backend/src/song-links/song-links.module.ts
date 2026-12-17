import { Module } from '@nestjs/common';
import { PageFetcher } from './page-fetcher.js';
import { SongLinksController } from './song-links.controller.js';
import { SongLinksService } from './song-links.service.js';

@Module({
  controllers: [SongLinksController],
  providers: [SongLinksService, PageFetcher],
  exports: [SongLinksService],
})
export class SongLinksModule {}
