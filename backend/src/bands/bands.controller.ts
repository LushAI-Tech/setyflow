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
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { uuid } from '../common/validation.js';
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
  constructor(private readonly bands: BandsService) {}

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
  rename(
    @CurrentUser('id') userId: string,
    @Param('bandId', { schema: uuid }) bandId: string,
    @Body({ schema: updateBandSchema }) body: UpdateBandDto,
  ) {
    return this.bands.rename(bandId, userId, body);
  }

  @Delete(':bandId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser('id') userId: string,
    @Param('bandId', { schema: uuid }) bandId: string,
  ) {
    await this.bands.remove(bandId, userId);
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
