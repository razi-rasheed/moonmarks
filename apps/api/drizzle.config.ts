import { defineConfig } from 'drizzle-kit';

// Only `dialect` is needed for `drizzle-kit generate`; the d1-http driver/creds
// are only required for push/studio against remote D1, which we don't use.
export default defineConfig({
  out: './drizzle',
  schema: './src/db/schema.ts',
  dialect: 'sqlite',
});
