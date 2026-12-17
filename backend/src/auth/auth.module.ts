import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { CredentialsService } from './credentials.service.js';
import { DrizzleEmailTokenStore } from './drizzle-email-token.store.js';
import { DrizzleSessionStore } from './drizzle-session.store.js';
import { EmailVerificationController } from './email-verification.controller.js';
import {
  EmailVerificationMailer,
  VerifyEmailMail,
} from './email-verification.mailer.js';
import { SessionAuth } from './session-auth.provider.js';

@Module({
  imports: [UsersModule],
  controllers: [AuthController, EmailVerificationController],
  providers: [
    CredentialsService,
    DrizzleSessionStore,
    DrizzleEmailTokenStore,
    EmailVerificationMailer,
    VerifyEmailMail,
    SessionAuth,
  ],
})
export class AuthModule {}
