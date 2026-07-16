import { env, exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

// Dev bypass is ON in the test env (wrangler.jsonc vars → miniflare), so /api/me
// returns the mock identity and no real JWT is needed.
async function api(path: string, init?: RequestInit) {
  return exports.default.fetch(`https://example.com${path}`, init);
}

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM items').run();
});

describe('items API', () => {
  it('GET /api/me returns the dev identity', async () => {
    const res = await api('/api/me');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ email: 'dev@example.com' });
  });

  it('GET /api/health reports db connectivity', async () => {
    const res = await api('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', db: true });
  });

  it('POST then GET returns the created item', async () => {
    const created = await api('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Moon', category: 'space', value: 7 }),
    });
    expect(created.status).toBe(201);
    const item = (await created.json()) as {
      id: string;
      title: string;
      value: number;
      createdAt: number;
    };
    expect(item.title).toBe('Moon');
    expect(typeof item.id).toBe('string');
    expect(typeof item.createdAt).toBe('number');

    const list = await api('/api/items');
    expect(list.status).toBe(200);
    const items = (await list.json()) as unknown[];
    expect(items).toHaveLength(1);
  });

  it('POST rejects invalid body with 400', async () => {
    const res = await api('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '', category: 'x', value: -1 }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: { code: 'validation_error', message: 'Invalid request body' },
    });
  });

  it('DELETE removes an item; deleting a missing id is 404', async () => {
    const created = await api('/api/items', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Gone', category: 'space', value: 1 }),
    });
    const { id } = (await created.json()) as { id: string };

    const del = await api(`/api/items/${id}`, { method: 'DELETE' });
    expect(del.status).toBe(200);
    expect(await del.json()).toEqual({ id });

    const missing = await api('/api/items/does-not-exist', { method: 'DELETE' });
    expect(missing.status).toBe(404);
    const body = (await missing.json()) as { error: { code: string; message: string } };
    expect(typeof body.error.code).toBe('string');
    expect(body.error.code.length).toBeGreaterThan(0);
    expect(typeof body.error.message).toBe('string');
    expect(body.error.message.length).toBeGreaterThan(0);
  });
});
