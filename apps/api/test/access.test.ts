import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { accessMiddleware, type Bindings, type Variables } from '../src/access';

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
    expect(await res.json()).toEqual({ email: 'dev@example.com', sub: 'dev-user' });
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
