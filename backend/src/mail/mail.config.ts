import type { ConfigService } from '@nestjs/config';
import {
  LogMailTransport,
  type MailModuleOptions,
  SesTransport,
} from '@nestjs/mail';

/**
 * How email is sent, from the environment:
 *
 * - `MAIL_DRIVER=ses`: Amazon SES in `SES_REGION`, from `MAIL_FROM`, which must
 *   be an address or domain verified in SES in that region. Credentials come
 *   from `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`, and need
 *   `ses:SendEmail` and `ses:SendRawEmail`.
 * - `MAIL_DRIVER=log` (the default): nothing is sent; each email, links
 *   included, is printed to the log. For development only.
 */
export function createMailOptions(config: ConfigService): MailModuleOptions {
  const driver = config.get<string>('MAIL_DRIVER') || 'log';
  const from = config.get<string>('MAIL_FROM');
  if (driver === 'ses') {
    const region = config.get<string>('SES_REGION');
    if (!region || !from)
      throw new Error('MAIL_DRIVER=ses needs SES_REGION and MAIL_FROM');
    return { transport: new SesTransport({ region }), from };
  }
  if (driver !== 'log')
    throw new Error(`MAIL_DRIVER must be "log" or "ses", not "${driver}"`);
  return {
    transport: new LogMailTransport(),
    from: from || 'Setyflow <no-reply@localhost>',
  };
}
