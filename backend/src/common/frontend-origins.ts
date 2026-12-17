import type { ConfigService } from '@nestjs/config';

/** Comma-separated list in FRONTEND_ORIGINS, e.g. "http://localhost:5173". */
export function frontendOrigins(config: ConfigService): string[] {
  return (config.get<string>('FRONTEND_ORIGINS') ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}
