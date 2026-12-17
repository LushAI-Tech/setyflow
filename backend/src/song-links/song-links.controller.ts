import { Controller, Get } from '@nestjs/common';
import { SongLinksService } from './song-links.service.js';

@Controller('song-links')
export class SongLinksController {
  constructor(private readonly links: SongLinksService) {}

  /** The sites a song can be added from by its link. */
  @Get('sites')
  sites() {
    return this.links.sites();
  }
}
