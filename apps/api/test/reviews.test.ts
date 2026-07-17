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

const review = {
  impact: 3,
  complexity: 4,
  ownership: 'top-down',
  timeliness: 2,
  comment: 'Solid.',
};

async function makeMark() {
  await api('/api/me', OWNER);
  await api('/api/profile', OWNER, {
    method: 'PATCH',
    body: JSON.stringify({ managerEmail: MANAGER }),
  });
  const res = await api('/api/marks', OWNER, {
    method: 'POST',
    body: JSON.stringify({
      title: 'T',
      description: 'D',
      impact: 4,
      complexity: 3,
      ownership: 'self-initiated',
      timeliness: 4,
      peers: [{ peerEmail: PEER }],
    }),
  });
  return (await res.json()) as { id: string };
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
});

describe('PUT /api/marks/:id/review', () => {
  it('manager submits a review with role=manager; it appears on the detail', async () => {
    const { id } = await makeMark();
    const res = await api(`/api/marks/${id}/review`, MANAGER, {
      method: 'PUT',
      body: JSON.stringify(review),
    });
    expect(res.status).toBe(200);
    const r = (await res.json()) as { role: string; reviewerEmail: string; ownerEmail: string };
    expect(r.role).toBe('manager');
    expect(r.reviewerEmail).toBe(MANAGER);
    expect(r.ownerEmail).toBe(OWNER);

    const detail = (await (await api(`/api/marks/${id}`, OWNER)).json()) as { reviews: unknown[] };
    expect(detail.reviews).toHaveLength(1);
  });

  it('peer submits with role=peer; re-submitting updates the same row (upsert)', async () => {
    const { id } = await makeMark();
    await api(`/api/marks/${id}/review`, PEER, { method: 'PUT', body: JSON.stringify(review) });
    await api(`/api/marks/${id}/review`, PEER, {
      method: 'PUT',
      body: JSON.stringify({ ...review, impact: 1 }),
    });
    const { results } = await env.DB.prepare(
      'SELECT COUNT(*) AS n, MAX(impact) AS mi FROM reviews WHERE mark_id = ?',
    )
      .bind(id)
      .all();
    expect((results[0] as { n: number }).n).toBe(1);
    expect((results[0] as { mi: number }).mi).toBe(1);
  });

  it('the owner cannot review their own mark (403)', async () => {
    const { id } = await makeMark();
    const res = await api(`/api/marks/${id}/review`, OWNER, {
      method: 'PUT',
      body: JSON.stringify(review),
    });
    expect(res.status).toBe(403);
  });

  it('a stranger cannot review (403)', async () => {
    const { id } = await makeMark();
    const res = await api(`/api/marks/${id}/review`, STRANGER, {
      method: 'PUT',
      body: JSON.stringify(review),
    });
    expect(res.status).toBe(403);
  });

  it('rejects a review missing a rating (400)', async () => {
    const { id } = await makeMark();
    const res = await api(`/api/marks/${id}/review`, MANAGER, {
      method: 'PUT',
      body: JSON.stringify({ impact: 3, complexity: 3, ownership: 'mixed' }),
    });
    expect(res.status).toBe(400);
  });
});
