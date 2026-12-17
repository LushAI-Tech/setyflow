import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { z } from 'zod';
import '../auth/auth.types.js';
import { BandsService } from './bands.service.js';

/** The token of an invite link: URL-safe base64. */
const inviteToken = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/, 'Not a link');

/** A band's invite link, for whoever opens it. */
@Controller('band-invites')
export class BandInvitesController {
  constructor(private readonly bands: BandsService) {}

  /** Which band it's for. Signed in or not: people see it before signing up. */
  @Public()
  @Get(':token')
  get(@Param('token', { schema: inviteToken }) token: string) {
    return this.bands.getInvite(token);
  }

  /** Joins the band as a member. Already in it: nothing changes. */
  @Post(':token/join')
  @HttpCode(HttpStatus.OK)
  join(
    @CurrentUser('id') userId: string,
    @Param('token', { schema: inviteToken }) token: string,
  ) {
    return this.bands.joinByInvite(token, userId);
  }
}
