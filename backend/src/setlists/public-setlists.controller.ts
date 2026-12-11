import { Controller, Get, Param, Sse } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { z } from 'zod';
import { LiveSyncService } from './live-sync.service.js';
import { SetlistsService } from './setlists.service.js';

/** The token of a public link: URL-safe base64. */
const publicToken = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/, 'Not a link');

/** Setlists shared with a public link: read-only, no sign-in needed. */
@Controller('public/setlists')
export class PublicSetlistsController {
  constructor(
    private readonly setlists: SetlistsService,
    private readonly liveSync: LiveSyncService,
  ) {}

  @Public()
  @Get(':token')
  get(@Param('token', { schema: publicToken }) token: string) {
    return this.setlists.getPublic(token);
  }

  /** Follows the conductor in the public live view. Throttled like any public route. */
  @Public()
  @Sse(':token/live/events')
  liveEvents(@Param('token', { schema: publicToken }) token: string) {
    return this.liveSync.publicEvents(token);
  }
}
