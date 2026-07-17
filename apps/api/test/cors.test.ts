import { describe, expect, it } from 'vitest';
import type { Bindings } from '../src/access';
import app from '../src/index';

const ORIGIN = 'http://localhost:5173';

// Env injected per-request via app.request's third arg. WEB_ORIGIN drives the
// allowed origin; the auth vars are present but must NOT be consulted for a
// preflight (cors short-circuits OPTIONS before accessMiddleware runs).
const env = {
  WEB_ORIGIN: ORIGIN,
  ACCESS_DEV_BYPASS: 'false',
  ACCESS_TEAM_DOMAIN: 'https://t.cloudflareaccess.com',
  ACCESS_AUD: 'aud',
} as Bindings;

describe('CORS preflight', () => {
  it('answers OPTIONS /api/items without a token, echoing the configured origin', async () => {
    const res = await app.request(
      '/api/items',
      {
        method: 'OPTIONS',
        headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'GET' },
      },
      env,
    );

    // Successful preflight (204), no auth required.
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(res.headers.get('Access-Control-Allow-Credentials')).toBe('true');
  });

  it('allows PATCH and PUT (mark update / review endpoints) and the X-Dev-User-Email header', async () => {
    const res = await app.request(
      '/api/marks/some-id',
      {
        method: 'OPTIONS',
        headers: {
          Origin: ORIGIN,
          'Access-Control-Request-Method': 'PATCH',
          'Access-Control-Request-Headers': 'X-Dev-User-Email',
        },
      },
      env,
    );

    expect(res.status).toBe(204);
    const allowedMethods = res.headers.get('Access-Control-Allow-Methods') ?? '';
    expect(allowedMethods).toContain('PATCH');
    expect(allowedMethods).toContain('PUT');
    const allowedHeaders = res.headers.get('Access-Control-Allow-Headers') ?? '';
    expect(allowedHeaders.toLowerCase()).toContain('x-dev-user-email');
  });
});
