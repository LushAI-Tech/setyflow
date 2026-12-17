import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { PasswordResetService, Public } from '@nestjs/authentication';
import { minutes, Throttle } from '@nestjs/throttler';
import {
  type PublicUser,
  toPublicUser,
  UsersRepository,
} from '../users/users.repository.js';
import {
  type ForgotPasswordDto,
  forgotPasswordSchema,
  type ResetPasswordDto,
  resetPasswordSchema,
} from './auth.schemas.js';

@Controller('auth/password')
export class PasswordResetController {
  constructor(
    private readonly resets: PasswordResetService,
    private readonly users: UsersRepository,
  ) {}

  /**
   * Emails a reset link if the address has an account. The answer is the same
   * either way, so it doesn't reveal who is registered.
   */
  @Public()
  @Throttle({ default: { limit: 5, ttl: minutes(15) } })
  @Post('forgot')
  @HttpCode(HttpStatus.NO_CONTENT)
  forgot(
    @Body({ schema: forgotPasswordSchema }) { email }: ForgotPasswordDto,
  ): void {
    this.resets.request(email);
  }

  /** Sets a new password, signs the user out everywhere, and in on this browser. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: minutes(15) } })
  @Post('reset')
  @HttpCode(HttpStatus.OK)
  async reset(
    @Body({ schema: resetPasswordSchema })
    { token, password }: ResetPasswordDto,
  ): Promise<PublicUser> {
    const done = await this.resets.reset(token, password, { signIn: true });
    const user = done && (await this.users.findById(done.userId));
    if (!user) {
      throw new BadRequestException(
        'This link has expired or was already used',
      );
    }
    return toPublicUser(user);
  }
}
