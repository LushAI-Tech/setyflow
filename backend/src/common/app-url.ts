import type { ConfigService } from '@nestjs/config';
import { frontendOrigins } from './frontend-origins.js';

/**
 * The web app's address, for links in emails: `APP_URL`, else the first of
 * `FRONTEND_ORIGINS`. Never taken from a request, which could name any host.
 */
export function appUrl(config: ConfigService): string {
  const url =
    config.get<string>('APP_URL') ||
    frontendOrigins(config)[0] ||
    'http://localhost:5173';
  return url.replace(/\/+$/, '');
}
