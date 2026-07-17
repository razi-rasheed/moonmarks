import { describe, expect, it } from 'vitest';
import {
  CreateMarkSchema,
  DimensionSchema,
  OwnershipSchema,
  UpdateProfileSchema,
  UpsertReviewSchema,
} from './index';

describe('DimensionSchema', () => {
  it('accepts 1..4', () => {
    for (const n of [1, 2, 3, 4]) expect(DimensionSchema.safeParse(n).success).toBe(true);
  });
  it('rejects 0, 5, and non-integers', () => {
    for (const n of [0, 5, 2.5]) expect(DimensionSchema.safeParse(n).success).toBe(false);
  });
});

describe('OwnershipSchema', () => {
  it('accepts the three values', () => {
    for (const v of ['self-initiated', 'top-down', 'mixed'])
      expect(OwnershipSchema.safeParse(v).success).toBe(true);
  });
  it('rejects anything else', () => {
    expect(OwnershipSchema.safeParse('other').success).toBe(false);
  });
});

describe('CreateMarkSchema', () => {
  const base = {
    title: 'Shipped auth',
    description: 'Delivered the Access JWT middleware.',
    impact: 4,
    complexity: 3,
    ownership: 'self-initiated',
    timeliness: 4,
  };

  it('accepts a minimal valid mark', () => {
    const r = CreateMarkSchema.safeParse(base);
    expect(r.success).toBe(true);
  });

  it('defaults status, and the optional arrays to empty', () => {
    const parsed = CreateMarkSchema.parse(base);
    expect(parsed.status).toBe('draft');
    expect(parsed.tags).toEqual([]);
    expect(parsed.peers).toEqual([]);
    expect(parsed.evidence).toEqual([]);
    expect(parsed.roadblocks).toEqual([]);
  });

  it('accepts nested peers/tags/evidence/roadblocks', () => {
    const r = CreateMarkSchema.safeParse({
      ...base,
      managerEmail: 'boss@example.com',
      periodStart: 1_700_000_000_000,
      tags: ['infra', 'mentoring'],
      peers: [{ peerEmail: 'peer@example.com' }],
      evidence: [{ url: 'https://example.com/pr/1', label: 'PR' }],
      roadblocks: [{ description: 'Flaky CI', url: 'https://example.com/ci' }],
    });
    expect(r.success).toBe(true);
  });

  it('rejects an out-of-range dimension', () => {
    expect(CreateMarkSchema.safeParse({ ...base, impact: 5 }).success).toBe(false);
  });

  it('rejects a bad ownership value', () => {
    expect(CreateMarkSchema.safeParse({ ...base, ownership: 'nope' }).success).toBe(false);
  });

  it('rejects a non-URL evidence link', () => {
    expect(CreateMarkSchema.safeParse({ ...base, evidence: [{ url: 'not-a-url' }] }).success).toBe(
      false,
    );
  });
});

describe('UpdateProfileSchema', () => {
  it('accepts a partial update', () => {
    expect(UpdateProfileSchema.safeParse({ displayName: 'Ada' }).success).toBe(true);
  });
  it('accepts managerEmail: null (unset)', () => {
    expect(UpdateProfileSchema.safeParse({ managerEmail: null }).success).toBe(true);
  });
  it('rejects a bad email', () => {
    expect(UpdateProfileSchema.safeParse({ managerEmail: 'nope' }).success).toBe(false);
  });
});

describe('UpsertReviewSchema', () => {
  it('requires all four ratings', () => {
    expect(
      UpsertReviewSchema.safeParse({ impact: 3, complexity: 3, ownership: 'mixed' }).success,
    ).toBe(false);
  });
  it('accepts all four + optional comment', () => {
    expect(
      UpsertReviewSchema.safeParse({
        impact: 3,
        complexity: 3,
        ownership: 'mixed',
        timeliness: 2,
        comment: 'Good work.',
      }).success,
    ).toBe(true);
  });
});
