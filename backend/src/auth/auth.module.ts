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
import { PasswordResetController } from './password-reset.controller.js';
import {
  PasswordResetMail,
  PasswordResetMailer,
} from './password-reset.mailer.js';
import { SessionAuth } from './session-auth.provider.js';

@Module({
  imports: [UsersModule],
  controllers: [
    AuthController,
    EmailVerificationController,
    PasswordResetController,
  ],
  providers: [
    CredentialsService,
    DrizzleSessionStore,
    DrizzleEmailTokenStore,
    EmailVerificationMailer,
    VerifyEmailMail,
    PasswordResetMailer,
    PasswordResetMail,
    SessionAuth,
  ],
})
export class AuthModule {}
