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
  UploadedFile,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { StoredUpload } from '@nestjs/storage';
import { minutes, Throttle } from '@nestjs/throttler';
import { uuid } from '../common/validation.js';
import {
  MAX_COVER_BYTES,
  MediaService,
  UploadImage,
} from '../media/media.service.js';
import {
  type PeopleSearchQuery,
  peopleSearchSchema,
} from '../users/people-search.js';
import '../auth/auth.types.js';
import {
  type AddMemberDto,
  addMemberSchema,
  type CreateBandDto,
  createBandSchema,
  type UpdateBandDto,
  updateBandSchema,
  type UpdateMemberDto,
  updateMemberSchema,
} from './bands.schemas.js';
import { BandsService } from './bands.service.js';

@Controller('bands')
export class BandsController {
  constructor(
    private readonly bands: BandsService,
    private readonly media: MediaService,
  ) {}

  @Get()
  list(@CurrentUser('id') userId: string) {
    return this.bands.listForUser(userId);
  }

  @Post()
  create(
    @CurrentUser('id') userId: string,
    @Body({ schema: createBandSchema }) body: CreateBandDto,
  ) {
    return this.bands.create(userId, body);
  }

  @Get(':bandId')
  get(
    @CurrentUser('id') userId: string,
    @Param('bandId', { schema: uuid }) bandId: string,
  ) {
    return this.bands.get(bandId, userId);
  }

  @Patch(':bandId')
  update(
    @CurrentUser('id') userId: string,
    @Param('bandId', { schema: uuid }) bandId: string,
    @Body({ schema: updateBandSchema }) body: UpdateBandDto,
  ) {
    return this.bands.update(bandId, userId, body);
  }

  /**
   * Uploads the band's cover image (owner/admin): multipart, the file in the
   * `image` field, up to 500 KB (the app sends a 16:9 JPEG compressed to fit).
   * Replaces and deletes any previous one.
   */
  @Put(':bandId/cover')
  @UploadImage('band-covers', { maxBytes: MAX_COVER_BYTES })
  async setCover(
    @CurrentUser('id') userId: string,
    @Param('bandId', { schema: uuid }) bandId: string,
    @UploadedFile() upload: StoredUpload | undefined,
  ) {
    const file = this.media.requireUpload(upload);
    // Not allowed (or no such band): the stored file is deleted again.
    const { band, previousKey } = await this.media.saveOrDiscard(file, () =>
      this.bands.setCover(bandId, userId, {
        key: file.key,
        url: this.media.urlFor(file.key),
      }),
    );
    await this.media.remove(previousKey);
    return band;
  }

  /** Removes the band's cover image (owner/admin). */
  @Delete(':bandId/cover')
  async removeCover(
    @CurrentUser('id') userId: string,
    @Param('bandId', { schema: uuid }) bandId: string,
  ) {
    const { band, previousKey } = await this.bands.setCover(
      bandId,
      userId,
      null,
    );
    await this.media.remove(previousKey);
    return band;
  }

  @Delete(':bandId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser('id') userId: string,
    @Param('bandId', { schema: uuid }) bandId: string,
  ) {
    await this.media.remove(await this.bands.remove(bandId, userId));
  }

  /** People to suggest while adding a member (owner/admin). */
  @Throttle({ default: { limit: 60, ttl: minutes(1) } })
  @Get(':bandId/member-candidates')
  memberCandidates(
    @CurrentUser('id') userId: string,
    @Param('bandId', { schema: uuid }) bandId: string,
    @Query({ schema: peopleSearchSchema }) query: PeopleSearchQuery,
  ) {
    return this.bands.memberCandidates(bandId, userId, query.q);
  }

  /** Owner/admin. Turns on the invite link, or gives it a new secret. */
  @Put(':bandId/invite-link')
  setInviteLink(
    @CurrentUser('id') userId: string,
    @Param('bandId', { schema: uuid }) bandId: string,
  ) {
    return this.bands.setInviteLink(bandId, userId, true);
  }

  /** Owner/admin. Turns the invite link off. */
  @Delete(':bandId/invite-link')
  removeInviteLink(
    @CurrentUser('id') userId: string,
    @Param('bandId', { schema: uuid }) bandId: string,
  ) {
    return this.bands.setInviteLink(bandId, userId, false);
  }

  @Post(':bandId/members')
  addMember(
    @CurrentUser('id') userId: string,
    @Param('bandId', { schema: uuid }) bandId: string,
    @Body({ schema: addMemberSchema }) body: AddMemberDto,
  ) {
    return this.bands.addMember(bandId, userId, body);
  }

  @Patch(':bandId/members/:userId')
  updateMember(
    @CurrentUser('id') userId: string,
    @Param('bandId', { schema: uuid }) bandId: string,
    @Param('userId', { schema: uuid }) memberId: string,
    @Body({ schema: updateMemberSchema }) body: UpdateMemberDto,
  ) {
    return this.bands.updateMember(bandId, userId, memberId, body);
  }

  /** Remove a member, or leave the band (your own user id). */
  @Delete(':bandId/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeMember(
    @CurrentUser('id') userId: string,
    @Param('bandId', { schema: uuid }) bandId: string,
    @Param('userId', { schema: uuid }) memberId: string,
  ) {
    await this.bands.removeMember(bandId, userId, memberId);
  }
}
