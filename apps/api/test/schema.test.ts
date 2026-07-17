import { env } from 'cloudflare:workers';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { beforeEach, describe, expect, it } from 'vitest';
import { marks, markTags, profiles, reviews } from '../src/db/schema';

const db = () => drizzle(env.DB);

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM reviews').run();
  await env.DB.prepare('DELETE FROM mark_tags').run();
  await env.DB.prepare('DELETE FROM marks').run();
  await env.DB.prepare('DELETE FROM profiles').run();
});

describe('schema', () => {
  it('inserts a profile with the default cadence interval', async () => {
    const [p] = await db()
      .insert(profiles)
      .values({ email: 'a@example.com', sub: 's1', displayName: 'A', cadenceAnchor: 0 })
      .returning();
    if (!p) throw new Error('profile insert failed');
    expect(p.cadenceIntervalDays).toBe(14);
    expect(typeof p.id).toBe('string');
  });

  it('inserts a mark and a child tag carrying ownerEmail', async () => {
    const [m] = await db()
      .insert(marks)
      .values({
        ownerEmail: 'a@example.com',
        title: 'T',
        description: 'D',
        impact: 4,
        complexity: 3,
        ownership: 'self-initiated',
        timeliness: 4,
        periodStart: 0,
      })
      .returning();
    if (!m) throw new Error('mark insert failed');
    await db().insert(markTags).values({ markId: m.id, ownerEmail: 'a@example.com', tag: 'infra' });
    const tags = await db().select().from(markTags).where(eq(markTags.markId, m.id)).all();
    expect(tags).toHaveLength(1);
    expect(tags[0]?.ownerEmail).toBe('a@example.com');
    expect(m.status).toBe('draft');
  });

  it('enforces one review per (markId, reviewerEmail)', async () => {
    const [m] = await db()
      .insert(marks)
      .values({
        ownerEmail: 'a@example.com',
        title: 'T',
        description: 'D',
        impact: 1,
        complexity: 1,
        ownership: 'mixed',
        timeliness: 1,
        periodStart: 0,
      })
      .returning();
    if (!m) throw new Error('mark insert failed');
    const row = {
      markId: m.id,
      ownerEmail: 'a@example.com',
      reviewerEmail: 'r@example.com',
      role: 'peer' as const,
      impact: 3,
      complexity: 3,
      ownership: 'mixed' as const,
      timeliness: 3,
      reviewedAt: 1,
    };
    await db().insert(reviews).values(row);
    await expect(db().insert(reviews).values(row)).rejects.toThrow();
  });
});
