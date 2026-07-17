import { env, exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

async function api(path: string, as?: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.set('content-type', 'application/json');
  if (as) headers.set('X-Dev-User-Email', as);
  return exports.default.fetch(`https://example.com${path}`, { ...init, headers });
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM profiles').run();
});

describe('profiles API', () => {
  it('GET /api/me upserts and returns a profile with a default display name', async () => {
    const res = await api('/api/me', 'ada@example.com');
    expect(res.status).toBe(200);
    const p = (await res.json()) as {
      email: string;
      displayName: string;
      cadenceIntervalDays: number;
    };
    expect(p.email).toBe('ada@example.com');
    expect(p.displayName).toBe('ada'); // email local-part default
    expect(p.cadenceIntervalDays).toBe(14);
  });

  it('GET /api/me is idempotent (one row per email)', async () => {
    await api('/api/me', 'ada@example.com');
    await api('/api/me', 'ada@example.com');
    const { results } = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM profiles WHERE email = 'ada@example.com'",
    ).all();
    expect((results[0] as { n: number }).n).toBe(1);
  });

  it('PATCH /api/profile updates name, manager, and cadence', async () => {
    await api('/api/me', 'ada@example.com');
    const res = await api('/api/profile', 'ada@example.com', {
      method: 'PATCH',
      body: JSON.stringify({
        displayName: 'Ada Lovelace',
        managerEmail: 'boss@example.com',
        cadenceIntervalDays: 7,
      }),
    });
    expect(res.status).toBe(200);
    const p = (await res.json()) as {
      displayName: string;
      managerEmail: string;
      cadenceIntervalDays: number;
    };
    expect(p.displayName).toBe('Ada Lovelace');
    expect(p.managerEmail).toBe('boss@example.com');
    expect(p.cadenceIntervalDays).toBe(7);
  });

  it('PATCH /api/profile rejects a bad manager email with 400', async () => {
    await api('/api/me', 'ada@example.com');
    const res = await api('/api/profile', 'ada@example.com', {
      method: 'PATCH',
      body: JSON.stringify({ managerEmail: 'not-an-email' }),
    });
    expect(res.status).toBe(400);
  });
});
