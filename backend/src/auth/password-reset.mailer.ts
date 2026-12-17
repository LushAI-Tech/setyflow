import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  type PasswordResetAccount,
  PasswordResetHandler,
  type PasswordResetLink,
} from '@nestjs/authentication';
import { html, type Mailable, Mailer } from '@nestjs/mail';
import { UsersRepository } from '../users/users.repository.js';

@Injectable()
export class PasswordResetMail implements Mailable<PasswordResetLink> {
  render({ url, email }: PasswordResetLink) {
    return {
      subject: 'Reset your Setyflow password',
      // Inline styles only: most mail apps drop the rest.
      html: html`<div
        style="max-width:480px;margin:0 auto;padding:24px;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1a0b3d"
      >
        <p style="font-size:22px;font-weight:bold">Setyflow</p>
        <p>Choose a new password for ${email}:</p>
        <p style="margin:28px 0">
          <a
            href="${url}"
            style="background:#6d4aff;color:#ffffff;padding:14px 26px;border-radius:999px;text-decoration:none;font-weight:bold"
            >Reset password</a
          >
        </p>
        <p>The link works once, for 1 hour.</p>
        <p style="color:#6b6480;font-size:14px">
          If you didn't ask for this, you can ignore this email. Your password
          stays the same.
        </p>
      </div>`,
    };
  }
}

/** Finds accounts, delivers reset links, and stores new passwords. */
@Injectable()
export class PasswordResetMailer extends PasswordResetHandler {
  constructor(
    private readonly users: UsersRepository,
    private readonly mailer: Mailer,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerHandler('passwordReset', this);
  }

  async findUser(email: string): Promise<PasswordResetAccount | null> {
    const user = await this.users.findByEmail(email);
    return user
      ? { id: user.id, email: user.email, passwordHash: user.passwordHash }
      : null;
  }

  async send(link: PasswordResetLink): Promise<void> {
    await this.mailer.send(PasswordResetMail, { to: link.email, data: link });
  }

  updatePassword(userId: string, passwordHash: string): Promise<void> {
    return this.users.updatePassword(userId, passwordHash);
  }
}
