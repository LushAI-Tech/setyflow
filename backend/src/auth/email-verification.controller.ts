import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  CurrentUser,
  EmailVerificationService,
  Public,
} from '@nestjs/authentication';
import { MailError } from '@nestjs/mail';
import { minutes, Throttle } from '@nestjs/throttler';
import type { PublicUser } from '../users/users.repository.js';
import { type VerifyEmailDto, verifyEmailSchema } from './auth.schemas.js';

@Controller('auth/email')
export class EmailVerificationController {
  private readonly logger = new Logger(EmailVerificationController.name);

  constructor(private readonly verification: EmailVerificationService) {}

  /** Emails a verification link to your own address. */
  @Throttle({ default: { limit: 5, ttl: minutes(15) } })
  @Post('verification')
  @HttpCode(HttpStatus.NO_CONTENT)
  async send(@CurrentUser() user: PublicUser): Promise<void> {
    if (user.emailVerified)
      throw new ConflictException('Your email is already verified');
    try {
      await this.verification.send(user);
    } catch (error) {
      if (!(error instanceof MailError)) throw error;
      this.logger.error(`Verification email not sent: ${error.message}`);
      throw new ServiceUnavailableException(
        'We couldn’t send the email. Please try again later.',
      );
    }
  }

  /**
   * Verifies the address a link was sent to. Called by the page the link
   * opens, signed in or not: mail scanners follow links with GET, and would
   * use it up.
   */
  @Public()
  @Throttle({ default: { limit: 20, ttl: minutes(15) } })
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  async verify(
    @Body({ schema: verifyEmailSchema }) { token }: VerifyEmailDto,
  ): Promise<{ email: string }> {
    const verified = await this.verification.verify(token);
    if (!verified) {
      throw new BadRequestException(
        'This link has expired or was already used',
      );
    }
    return { email: verified.email };
  }
}
