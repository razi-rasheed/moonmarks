declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    ACCESS_TEAM_DOMAIN: string;
    ACCESS_AUD: string;
    ACCESS_DEV_BYPASS?: string;
    DEV_USER_EMAIL?: string;
    TEST_MIGRATIONS: import('cloudflare:test').D1Migration[];
  }
  // Declares the worker's exports so `exports.default.fetch(...)` (from
  // `cloudflare:workers`) type-checks in tests — mirrors what `wrangler types`
  // generates from `main` in wrangler.jsonc.
  interface GlobalProps {
    mainModule: typeof import('../src/index');
  }
}
