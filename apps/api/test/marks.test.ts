import { env, exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';

async function api(path: string, as: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  headers.set('content-type', 'application/json');
  headers.set('X-Dev-User-Email', as);
  return exports.default.fetch(`https://example.com${path}`, { ...init, headers });
}

const OWNER = 'owner@example.com';
const MANAGER = 'manager@example.com';
const PEER = 'peer@example.com';
const STRANGER = 'stranger@example.com';

async function createOwnerWithManager() {
  await api('/api/me', OWNER); // upsert owner profile
  await api('/api/profile', OWNER, {
    method: 'PATCH',
    body: JSON.stringify({ managerEmail: MANAGER }),
  });
}

const body = {
  title: 'Shipped auth',
  description: 'Access JWT middleware.',
  impact: 4,
  complexity: 3,
  ownership: 'self-initiated',
  timeliness: 4,
  tags: ['infra'],
  peers: [{ peerEmail: PEER }],
  evidence: [{ url: 'https://example.com/pr/1', label: 'PR' }],
  roadblocks: [{ description: 'Flaky CI' }],
};

beforeEach(async () => {
  for (const t of [
    'reviews',
    'mark_roadblocks',
    'mark_evidence',
    'mark_tags',
    'mark_peers',
    'marks',
    'profiles',
  ])
    await env.DB.prepare(`DELETE FROM ${t}`).run();
});

describe('marks create / detail / delete', () => {
  it('creates a mark, derives period, denormalizes ownerEmail to children', async () => {
    await createOwnerWithManager();
    const res = await api('/api/marks', OWNER, { method: 'POST', body: JSON.stringify(body) });
    expect(res.status).toBe(201);
    const mark = (await res.json()) as {
      id: string;
      ownerEmail: string;
      managerEmail: string;
      periodStart: number;
      tags: string[];
      peers: string[];
      evidence: { url: string }[];
      roadblocks: { description: string }[];
    };
    expect(mark.ownerEmail).toBe(OWNER);
    expect(mark.managerEmail).toBe(MANAGER); // defaulted from profile
    expect(typeof mark.periodStart).toBe('number');
    expect(mark.tags).toEqual(['infra']);
    expect(mark.peers).toEqual([PEER]);
    expect(mark.evidence).toHaveLength(1);
    expect(mark.roadblocks).toHaveLength(1);

    const { results } = await env.DB.prepare('SELECT owner_email FROM mark_tags WHERE mark_id = ?')
      .bind(mark.id)
      .all();
    expect((results[0] as { owner_email: string }).owner_email).toBe(OWNER);
  });

  it('owner reads own mark; manager and peer can read; stranger gets 404', async () => {
    await createOwnerWithManager();
    const created = await api('/api/marks', OWNER, { method: 'POST', body: JSON.stringify(body) });
    const { id } = (await created.json()) as { id: string };

    expect((await api(`/api/marks/${id}`, OWNER)).status).toBe(200);
    expect((await api(`/api/marks/${id}`, MANAGER)).status).toBe(200);
    expect((await api(`/api/marks/${id}`, PEER)).status).toBe(200);
    expect((await api(`/api/marks/${id}`, STRANGER)).status).toBe(404);
  });

  it('only the owner can delete; delete removes children', async () => {
    await createOwnerWithManager();
    const created = await api('/api/marks', OWNER, { method: 'POST', body: JSON.stringify(body) });
    const { id } = (await created.json()) as { id: string };

    expect((await api(`/api/marks/${id}`, MANAGER, { method: 'DELETE' })).status).toBe(404);
    expect((await api(`/api/marks/${id}`, OWNER, { method: 'DELETE' })).status).toBe(200);

    const { results } = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM mark_tags WHERE mark_id = ?',
    )
      .bind(id)
      .all();
    expect((results[0] as { n: number }).n).toBe(0);
  });

  it('rejects an invalid mark body with 400', async () => {
    await createOwnerWithManager();
    const res = await api('/api/marks', OWNER, {
      method: 'POST',
      body: JSON.stringify({ ...body, impact: 9 }),
    });
    expect(res.status).toBe(400);
  });

  it('dedupes duplicate tags and peers on create instead of hitting the unique index', async () => {
    await createOwnerWithManager();
    const res = await api('/api/marks', OWNER, {
      method: 'POST',
      body: JSON.stringify({
        ...body,
        tags: ['infra', 'infra'],
        peers: [{ peerEmail: PEER }, { peerEmail: PEER }],
      }),
    });
    expect(res.status).toBe(201);
    const mark = (await res.json()) as { tags: string[]; peers: string[] };
    expect(mark.tags).toEqual(['infra']);
    expect(mark.peers).toEqual([PEER]);
  });
});

describe('marks update', () => {
  it('owner patches scalars and replaces tags; non-owner cannot patch', async () => {
    await createOwnerWithManager();
    const created = await api('/api/marks', OWNER, { method: 'POST', body: JSON.stringify(body) });
    const { id } = (await created.json()) as { id: string };

    // Manager may read but not patch.
    expect(
      (
        await api(`/api/marks/${id}`, MANAGER, {
          method: 'PATCH',
          body: JSON.stringify({ impact: 1 }),
        })
      ).status,
    ).toBe(404);

    const res = await api(`/api/marks/${id}`, OWNER, {
      method: 'PATCH',
      body: JSON.stringify({ title: 'Renamed', impact: 2, tags: ['infra', 'security'] }),
    });
    expect(res.status).toBe(200);
    const mark = (await res.json()) as { title: string; impact: number; tags: string[] };
    expect(mark.title).toBe('Renamed');
    expect(mark.impact).toBe(2);
    expect(mark.tags.sort()).toEqual(['infra', 'security']);
  });

  it('replacing peers re-denormalizes ownerEmail and clears old rows', async () => {
    await createOwnerWithManager();
    const created = await api('/api/marks', OWNER, { method: 'POST', body: JSON.stringify(body) });
    const { id } = (await created.json()) as { id: string };

    const res = await api(`/api/marks/${id}`, OWNER, {
      method: 'PATCH',
      body: JSON.stringify({ peers: [{ peerEmail: 'newpeer@example.com' }] }),
    });
    const mark = (await res.json()) as { peers: string[] };
    expect(mark.peers).toEqual(['newpeer@example.com']);

    const { results } = await env.DB.prepare('SELECT owner_email FROM mark_peers WHERE mark_id = ?')
      .bind(id)
      .all();
    expect(results).toHaveLength(1);
    expect((results[0] as { owner_email: string }).owner_email).toBe(OWNER);
  });
});
