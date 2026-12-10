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
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { uuid } from '../common/validation.js';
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
  type ReorderItemsDto,
  reorderItemsSchema,
  type UpdateItemDto,
  updateItemSchema,
  type UpdateSetlistDto,
  updateSetlistSchema,
  type UpdateShareDto,
  updateShareSchema,
} from './setlists.schemas.js';
import { SetlistsService } from './setlists.service.js';

/**
 * Setlists, their items and shares. Roles (viewer < editor < owner) come
 * from `SetlistAccess`; no access at all is a 404.
 */
@Controller('setlists')
export class SetlistsController {
  constructor(private readonly setlists: SetlistsService) {}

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

  /* ---- shares ---- */

  @Get(':setlistId/shares')
  listShares(
    @CurrentUser('id') userId: string,
    @Param('setlistId', { schema: uuid }) setlistId: string,
  ) {
    return this.setlists.listShares(setlistId, userId);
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
