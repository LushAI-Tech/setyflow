import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Sse,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { minutes, SkipThrottle, Throttle } from '@nestjs/throttler';
import { uuid } from '../common/validation.js';
import {
  type PeopleSearchQuery,
  peopleSearchSchema,
} from '../users/people-search.js';
import '../auth/auth.types.js';
import {
  type CreateItemDto,
  createItemSchema,
  type CreateSetlistDto,
  createSetlistSchema,
  type CreateShareDto,
  createShareSchema,
  type DuplicateSetlistDto,
  duplicateSetlistSchema,
  type LibrarySearchQuery,
  librarySearchSchema,
  type LivePositionDto,
  livePositionSchema,
  type ReorderItemsDto,
  reorderItemsSchema,
  type StartLiveSyncDto,
  startLiveSyncSchema,
  type UpdateItemDto,
  updateItemSchema,
  type UpdateSetlistDto,
  updateSetlistSchema,
  type UpdateShareDto,
  updateShareSchema,
  type SetMemberAccessDto,
  setMemberAccessSchema,
  type UpdateMemberAccessDto,
  updateMemberAccessSchema,
} from './setlists.schemas.js';
import { LiveSyncService } from './live-sync.service.js';
import { SetlistMembersService } from './setlist-members.service.js';
import { SetlistsService } from './setlists.service.js';

/**
 * Setlists, their items and shares. Roles (viewer < editor < owner) come
 * from `SetlistAccess`; no access at all is a 404.
 */
@Controller('setlists')
export class SetlistsController {
  constructor(
    private readonly setlists: SetlistsService,
    private readonly liveSync: LiveSyncService,
    private readonly members: SetlistMembersService,
  ) {}

  /* ---- setlists ---- */

  @Get()
  list(@CurrentUser('id') userId: string) {
    return this.setlists.list(userId);
  }

  @Post()
  create(
    @CurrentUser('id') userId: string,
    @Body({ schema: createSetlistSchema }) body: CreateSetlistDto,
  ) {
    return this.setlists.create(userId, body);
  }

  @Get(':setlistId')
  get(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
  ) {
    return this.setlists.get(setlistId, userId);
  }

  /** Editor. */
  @Patch(':setlistId')
  update(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
    @Body({ schema: updateSetlistSchema }) body: UpdateSetlistDto,
  ) {
    return this.setlists.update(setlistId, userId, body);
  }

  /** Owner. */
  @Delete(':setlistId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
  ) {
    await this.setlists.remove(setlistId, userId);
  }

  /** Owner. A draft copy with the same owner and items; no shares, no live progress. */
  @Post(':setlistId/duplicate')
  duplicate(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
    @Body({ schema: duplicateSetlistSchema }) body: DuplicateSetlistDto,
  ) {
    return this.setlists.duplicate(setlistId, userId, body);
  }

  /* ---- items (editor) ---- */

  @Post(':setlistId/items')
  addItem(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
    @Body({ schema: createItemSchema }) body: CreateItemDto,
  ) {
    return this.setlists.addItem(setlistId, userId, body);
  }

  /** Editor. Songs of this setlist's library to pick from (`?q=` searches). */
  @Get(':setlistId/library')
  searchLibrary(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
    @Query({ schema: librarySearchSchema }) query: LibrarySearchQuery,
  ) {
    return this.setlists.searchLibrary(setlistId, userId, query.q);
  }

  @Put(':setlistId/items/order')
  reorder(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
    @Body({ schema: reorderItemsSchema }) body: ReorderItemsDto,
  ) {
    return this.setlists.reorder(setlistId, userId, body);
  }

  /* ---- live: sync to conductor ---- */

  /** Viewer. Whether sync is on, who conducts and where they are. */
  @Get(':setlistId/live/sync')
  getLiveSync(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
  ) {
    return this.liveSync.get(setlistId, userId);
  }

  /** Owner. Turn sync on (you conduct), or hand conducting to an editor. */
  @Put(':setlistId/live/sync')
  startLiveSync(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
    @Body({ schema: startLiveSyncSchema }) body: StartLiveSyncDto,
  ) {
    return this.liveSync.start(setlistId, userId, body);
  }

  /** Owner. Turn sync off. */
  @Delete(':setlistId/live/sync')
  @HttpCode(HttpStatus.NO_CONTENT)
  async stopLiveSync(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
  ) {
    await this.liveSync.stop(setlistId, userId);
  }

  /** The conductor. Move everyone to an item. */
  @Put(':setlistId/live/sync/position')
  // A conductor taps through songs quickly.
  @SkipThrottle()
  setLivePosition(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
    @Body({ schema: livePositionSchema }) body: LivePositionDto,
  ) {
    return this.liveSync.setPosition(setlistId, userId, body.itemId);
  }

  /** Owner. Who conducting can be handed to. */
  @Get(':setlistId/live/sync/conductors')
  liveConductors(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
  ) {
    return this.liveSync.conductors(setlistId, userId);
  }

  /** Viewer. Sync changes as Server-Sent Events (`sync` events, and `ping`s). */
  @Sse(':setlistId/live/sync/events')
  @SkipThrottle()
  liveSyncEvents(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
  ) {
    return this.liveSync.events(setlistId, userId);
  }

  @Post(':setlistId/live/reset')
  @HttpCode(HttpStatus.OK)
  resetLive(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
  ) {
    return this.setlists.resetLive(setlistId, userId);
  }

  @Patch(':setlistId/items/:itemId')
  updateItem(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
    @Param('itemId', { schema: uuid }) itemId: string,
    @Body({ schema: updateItemSchema }) body: UpdateItemDto,
  ) {
    return this.setlists.updateItem(setlistId, itemId, userId, body);
  }

  @Delete(':setlistId/items/:itemId')
  removeItem(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
    @Param('itemId', { schema: uuid }) itemId: string,
  ) {
    return this.setlists.removeItem(setlistId, itemId, userId);
  }

  /* ---- public link ---- */

  /** Owner. Turns on the public link, or gives it a new secret. */
  @Put(':setlistId/public-link')
  setPublicLink(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
  ) {
    return this.setlists.setPublicLink(setlistId, userId);
  }

  /** Owner. Turns the public link off. */
  @Delete(':setlistId/public-link')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removePublicLink(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
  ) {
    await this.setlists.removePublicLink(setlistId, userId);
  }

  /* ---- band members ---- */

  /** Who gets the setlist without a share: its owner, or its band's members and their roles. */
  @Get(':setlistId/members')
  listMembers(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
  ) {
    return this.members.list(setlistId, userId);
  }

  /** Owner. What the band's plain members get by default. */
  @Patch(':setlistId/members')
  setMemberDefault(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
    @Body({ schema: updateMemberAccessSchema }) body: UpdateMemberAccessDto,
  ) {
    return this.members.setDefault(setlistId, userId, body);
  }

  /** Owner. One plain member's access; `access: null` goes back to the default. */
  @Put(':setlistId/members/:memberId')
  setMemberAccess(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
    @Param('memberId', { schema: uuid }) memberId: string,
    @Body({ schema: setMemberAccessSchema }) body: SetMemberAccessDto,
  ) {
    return this.members.setMember(setlistId, memberId, userId, body);
  }

  /* ---- shares ---- */

  @Get(':setlistId/shares')
  listShares(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
  ) {
    return this.setlists.listShares(setlistId, userId);
  }

  /** Owner. People to suggest while sharing. */
  @Throttle({ default: { limit: 60, ttl: minutes(1) } })
  @Get(':setlistId/share-candidates')
  shareCandidates(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
    @Query({ schema: peopleSearchSchema }) query: PeopleSearchQuery,
  ) {
    return this.setlists.shareCandidates(setlistId, userId, query.q);
  }

  /** Owner. */
  @Post(':setlistId/shares')
  addShare(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
    @Body({ schema: createShareSchema }) body: CreateShareDto,
  ) {
    return this.setlists.addShare(setlistId, userId, body);
  }

  /** Owner. */
  @Patch(':setlistId/shares/:shareId')
  updateShare(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
    @Param('shareId', { schema: uuid }) shareId: string,
    @Body({ schema: updateShareSchema }) body: UpdateShareDto,
  ) {
    return this.setlists.updateShare(setlistId, shareId, userId, body);
  }

  /** Owner removes any share; a guest may remove their own. */
  @Delete(':setlistId/shares/:shareId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeShare(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
    @Param('shareId', { schema: uuid }) shareId: string,
  ) {
    await this.setlists.removeShare(setlistId, shareId, userId);
  }
}
