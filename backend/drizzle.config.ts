import { defineConfig } from 'drizzle-kit';

// drizzle-kit loads .env from this directory itself.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
