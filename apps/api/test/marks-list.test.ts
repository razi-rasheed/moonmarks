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
const OTHER = 'other@example.com';

function markBody(over: Record<string, unknown>) {
  return JSON.stringify({
    title: 'T',
    description: 'D',
    impact: 3,
    complexity: 3,
    ownership: 'mixed',
    timeliness: 3,
    ...over,
  });
}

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
  await api('/api/me', OWNER);
  await api('/api/profile', OWNER, {
    method: 'PATCH',
    body: JSON.stringify({ managerEmail: MANAGER }),
  });
});

async function seed() {
  await api('/api/marks', OWNER, {
    method: 'POST',
    body: markBody({
      title: 'Alpha infra',
      tags: ['infra'],
      peers: [{ peerEmail: PEER }],
      status: 'submitted',
    }),
  });
  await api('/api/marks', OWNER, {
    method: 'POST',
    body: markBody({ title: 'Beta docs', tags: ['docs'], status: 'draft', impact: 1 }),
  });
  // A mark owned by OTHER, not visible to OWNER/MANAGER/PEER.
  await api('/api/me', OTHER);
  await api('/api/marks', OTHER, { method: 'POST', body: markBody({ title: 'Gamma' }) });
}

describe('GET /api/marks', () => {
  it('owner sees own marks with tags + peers on each row', async () => {
    await seed();
    const res = await api('/api/marks', OWNER);
    expect(res.status).toBe(200);
    const rows = (await res.json()) as { title: string; tags: string[]; peers: string[] }[];
    expect(rows).toHaveLength(2);
    const alpha = rows.find((r) => r.title === 'Alpha infra');
    expect(alpha?.tags).toEqual(['infra']);
    expect(alpha?.peers).toEqual([PEER]);
  });

  it('manager sees the reports marks; peer sees only marks they are on; stranger sees none', async () => {
    await seed();
    expect(((await (await api('/api/marks', MANAGER)).json()) as unknown[]).length).toBe(2);
    const peerRows = (await (await api('/api/marks', PEER)).json()) as { title: string }[];
    expect(peerRows.map((r) => r.title)).toEqual(['Alpha infra']);
    expect(
      ((await (await api('/api/marks', 'nobody@example.com')).json()) as unknown[]).length,
    ).toBe(0);
  });

  it('filters by status and tag, and searches title/description', async () => {
    await seed();
    expect(
      ((await (await api('/api/marks?status=submitted', OWNER)).json()) as unknown[]).length,
    ).toBe(1);
    expect(((await (await api('/api/marks?tag=docs', OWNER)).json()) as unknown[]).length).toBe(1);
    const q = (await (await api('/api/marks?q=alpha', OWNER)).json()) as { title: string }[];
    expect(q.map((r) => r.title)).toEqual(['Alpha infra']);
  });

  it('sorts by impact ascending', async () => {
    await seed();
    const rows = (await (await api('/api/marks?sort=impact&order=asc', OWNER)).json()) as {
      title: string;
      impact: number;
    }[];
    expect(rows[0]?.title).toBe('Beta docs'); // impact 1 first
  });

  it('falls back to createdAt-desc when ?sort names a prototype-chain member', async () => {
    await seed();
    const fallback = (await (await api('/api/marks', OWNER)).json()) as { title: string }[];
    const res = await api('/api/marks?sort=constructor', OWNER);
    expect(res.status).toBe(200);
    const rows = (await res.json()) as { title: string }[];
    expect(rows.map((r) => r.title)).toEqual(fallback.map((r) => r.title));
  });
});
