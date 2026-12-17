import { Module } from '@nestjs/common';
import { BandsModule } from '../bands/bands.module.js';
import { SongLinksModule } from '../song-links/song-links.module.js';
import { WritersModule } from '../writers/writers.module.js';
import { SongsController } from './songs.controller.js';
import { SongsService } from './songs.service.js';

@Module({
  imports: [BandsModule, SongLinksModule, WritersModule],
  controllers: [SongsController],
  providers: [SongsService],
})
export class SongsModule {}
