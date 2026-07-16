import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';

// Idempotent: applyD1Migrations only applies not-yet-applied migrations.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
