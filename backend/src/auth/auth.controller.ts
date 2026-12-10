import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { CurrentUser, Public, SignInService } from '@nestjs/authentication';
import { minutes, Throttle } from '@nestjs/throttler';
import type { PublicUser } from '../users/users.repository.js';
import {
  type LoginDto,
  loginSchema,
  type SignUpDto,
  signUpSchema,
} from './auth.schemas.js';
import { CredentialsService } from './credentials.service.js';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly signInService: SignInService,
  ) {}

  /** Creates an account and signs it in (sets the session cookie). */
  @Public()
  @Throttle({ default: { limit: 5, ttl: minutes(15) } })
  @Post('sign-up')
  async signUp(
    @Body({ schema: signUpSchema }) body: SignUpDto,
  ): Promise<PublicUser> {
    const user = await this.credentials.register(body);
    await this.signInService.signIn(user.id, { method: 'password' });
    return user;
  }

  /** Signs in with email and password (sets the session cookie). */
  @Public()
  @Throttle({ default: { limit: 10, ttl: minutes(15) } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body({ schema: loginSchema }) body: LoginDto,
  ): Promise<PublicUser> {
    const user = await this.credentials.verify(body);
    if (!user) throw new UnauthorizedException('Invalid email or password');
    await this.signInService.signIn(user.id, { method: 'password' });
    return user;
  }

  /** Ends this browser's session and clears the cookie. */
  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(): Promise<void> {
    await this.signInService.signOut();
  }

  /** The signed-in user; 401 without a valid session. */
  @Get('me')
  me(@CurrentUser() user: PublicUser): PublicUser {
    return user;
  }
}
