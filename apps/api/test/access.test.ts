import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { accessMiddleware, type Bindings, type Variables } from '../src/access';
import app from '../src/index';

function appWith(bindings: Partial<Bindings>) {
  const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();
  app.use('*', accessMiddleware);
  app.get('/whoami', (c) => c.json(c.get('user')));
  return (headers: Record<string, string> = {}) =>
    app.request('/whoami', { headers }, bindings as Bindings);
}

describe('accessMiddleware', () => {
  it('injects a mock identity when ACCESS_DEV_BYPASS=true', async () => {
    const call = appWith({ ACCESS_DEV_BYPASS: 'true', DEV_USER_EMAIL: 'dev@example.com' });
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ email: 'dev@example.com', sub: 'dev-dev@example.com' });
  });

  it('returns 401 when no token is present and bypass is off', async () => {
    const call = appWith({
      ACCESS_DEV_BYPASS: 'false',
      ACCESS_TEAM_DOMAIN: 'https://t.cloudflareaccess.com',
      ACCESS_AUD: 'aud',
    });
    const res = await call();
    expect(res.status).toBe(401);
  });

  it('returns 401 for a bogus token', async () => {
    const call = appWith({
      ACCESS_DEV_BYPASS: 'false',
      ACCESS_TEAM_DOMAIN: 'https://t.cloudflareaccess.com',
      ACCESS_AUD: 'aud',
    });
    const res = await call({ 'Cf-Access-Jwt-Assertion': 'not.a.jwt' });
    expect(res.status).toBe(401);
  });
});

// The bypass fires ONLY on the exact string "true". Prove a truthy-but-not-"true"
// value does NOT engage it: with no token, the request must be rejected 401 with
// the uniform error envelope. Env is injected per-request via app.request's third
// arg, so no mock JWKS is needed (the guard rejects before jwtVerify runs). The
// valid-JWT happy path is out of scope.
describe('ACCESS_DEV_BYPASS exact-equality guard', () => {
  const baseEnv = {
    WEB_ORIGIN: 'http://localhost:5173',
    ACCESS_TEAM_DOMAIN: 'https://t.cloudflareaccess.com',
    ACCESS_AUD: 'aud',
  };

  for (const value of ['TRUE', '1']) {
    it(`does NOT bypass when ACCESS_DEV_BYPASS="${value}"`, async () => {
      const res = await app.request('/api/items', {}, {
        ...baseEnv,
        ACCESS_DEV_BYPASS: value,
      } as Bindings);
      expect(res.status).toBe(401);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(typeof body.error.code).toBe('string');
      expect(body.error.code.length).toBeGreaterThan(0);
      expect(typeof body.error.message).toBe('string');
      expect(body.error.message.length).toBeGreaterThan(0);
    });
  }
});
