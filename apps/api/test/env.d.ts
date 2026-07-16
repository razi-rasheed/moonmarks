declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    ACCESS_TEAM_DOMAIN: string;
    ACCESS_AUD: string;
    ACCESS_DEV_BYPASS?: string;
    DEV_USER_EMAIL?: string;
    TEST_MIGRATIONS: import('cloudflare:test').D1Migration[];
  }
}
