import {
  type INestApplication,
  StandardSchemaValidationPipe,
} from '@nestjs/common';

/** App-wide setup shared by `main.ts` and the e2e tests. */
export function configureApp<T extends INestApplication>(app: T): T {
  // Validates `@Body({ schema })` etc. with Zod; 400 with field messages on failure.
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  return app;
}
