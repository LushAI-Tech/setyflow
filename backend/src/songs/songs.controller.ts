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
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { minutes, Throttle } from '@nestjs/throttler';
import { uuid } from '../common/validation.js';
import '../auth/auth.types.js';
import {
  type AddSongFromLinkDto,
  addSongFromLinkSchema,
  type CopySongDto,
  copySongSchema,
  type CreateSongDto,
  createSongSchema,
  type ListSongsQuery,
  listSongsQuerySchema,
  type UpdateSongDto,
  updateSongSchema,
} from './songs.schemas.js';
import { SongsService } from './songs.service.js';

@Controller('songs')
export class SongsController {
  constructor(private readonly songs: SongsService) {}

  /** `?bandId=` for a band's library, none for your personal one. */
  @Get()
  list(
    @CurrentUser('id') userId: string,
    @Query({ schema: listSongsQuerySchema }) query: ListSongsQuery,
  ) {
    return this.songs.list(userId, query);
  }

  @Post()
  create(
    @CurrentUser('id') userId: string,
    @Body({ schema: createSongSchema }) body: CreateSongDto,
  ) {
    return this.songs.create(userId, body);
  }

  /** Adds the song on a web page, lyrics included, to one of your libraries. */
  @Post('from-link')
  @Throttle({ default: { limit: 20, ttl: minutes(1) } })
  addFromLink(
    @CurrentUser('id') userId: string,
    @Body({ schema: addSongFromLinkSchema }) body: AddSongFromLinkDto,
  ) {
    return this.songs.addFromLink(userId, body);
  }

  @Get(':songId')
  get(
    @CurrentUser('id') userId: string,
    @Param('songId', { schema: uuid }) songId: string,
  ) {
    return this.songs.get(songId, userId);
  }

  @Patch(':songId')
  update(
    @CurrentUser('id') userId: string,
    @Param('songId', { schema: uuid }) songId: string,
    @Body({ schema: updateSongSchema }) body: UpdateSongDto,
  ) {
    return this.songs.update(songId, userId, body);
  }

  /** Copies the song into another of your libraries. 201 with the new song. */
  @Post(':songId/copy')
  copy(
    @CurrentUser('id') userId: string,
    @Param('songId', { schema: uuid }) songId: string,
    @Body({ schema: copySongSchema }) body: CopySongDto,
  ) {
    return this.songs.copy(songId, userId, body);
  }

  /** Replaces the song's details with the catalog entry it was added from. */
  @Post(':songId/sync-catalog')
  @HttpCode(HttpStatus.OK)
  syncFromCatalog(
    @CurrentUser('id') userId: string,
    @Param('songId', { schema: uuid }) songId: string,
  ) {
    return this.songs.syncFromCatalog(songId, userId);
  }

  @Delete(':songId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser('id') userId: string,
    @Param('songId', { schema: uuid }) songId: string,
  ) {
    await this.songs.remove(songId, userId);
  }
}
