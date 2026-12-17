import {
  type INestApplication,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { frontendOrigins } from './common/frontend-origins.js';

/** App-wide setup shared by `main.ts` and the e2e tests. */
export function configureApp<T extends INestApplication>(app: T): T {
  // Validates `@Body({ schema })` etc. with Zod; 400 with field messages on failure.
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  // Lets the web app call the API from its own domain; `credentials` allows the
  // session cookie. Only listed origins: never reflect arbitrary ones.
  app.enableCors({
    origin: frontendOrigins(app.get(ConfigService)),
    credentials: true,
  });
  return app;
}
