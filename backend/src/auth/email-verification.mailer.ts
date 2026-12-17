import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  EmailVerificationHandler,
  type EmailVerificationLink,
} from '@nestjs/authentication';
import { html, type Mailable, Mailer } from '@nestjs/mail';
import { UsersRepository } from '../users/users.repository.js';

@Injectable()
export class VerifyEmailMail implements Mailable<EmailVerificationLink> {
  render({ url, email }: EmailVerificationLink) {
    return {
      subject: 'Verify your email for Setyflow',
      // Inline styles only: most mail apps drop the rest.
      html: html`<div
        style="max-width:480px;margin:0 auto;padding:24px;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1a0b3d"
      >
        <p style="font-size:22px;font-weight:bold">Setyflow</p>
        <p>Confirm that ${email} is your email address:</p>
        <p style="margin:28px 0">
          <a
            href="${url}"
            style="background:#6d4aff;color:#ffffff;padding:14px 26px;border-radius:999px;text-decoration:none;font-weight:bold"
            >Verify email</a
          >
        </p>
        <p>The link works once, for 24 hours.</p>
        <p style="color:#6b6480;font-size:14px">
          If you didn't ask for this, you can ignore this email.
        </p>
      </div>`,
    };
  }
}

/** Delivers verification links, and records a verified address. */
@Injectable()
export class EmailVerificationMailer extends EmailVerificationHandler {
  constructor(
    private readonly users: UsersRepository,
    private readonly mailer: Mailer,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerHandler('emailVerification', this);
  }

  async send(link: EmailVerificationLink): Promise<void> {
    await this.mailer.send(VerifyEmailMail, { to: link.email, data: link });
  }

  markVerified(userId: string, email: string): Promise<boolean> {
    return this.users.markEmailVerified(userId, email);
  }
}
