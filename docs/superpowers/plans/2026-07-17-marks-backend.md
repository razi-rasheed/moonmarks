# Marks Backend — Core Data Model & API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the fully-typed, fully-tested backend (D1 schema, shared Zod schemas, Access identity persistence, Hono API) for the moonmarks self-evaluation platform: **profiles** + **marks** with reviewer assessments.

**Architecture:** Follows the existing `items` vertical slice exactly — Zod schemas in `@moonmarks/shared` → Drizzle tables in `apps/api/src/db/schema.ts` → thin Hono handlers chained onto one expression (so `AppType` accumulates for the `hc` client) that delegate to focused helper modules under `apps/api/src/lib/`. Verified end-to-end with Vitest + D1 (`@cloudflare/vitest-pool-workers`); no frontend in this cycle.

**Tech Stack:** Cloudflare Workers, Hono 4.12, `@hono/zod-validator` 0.9, Drizzle ORM 0.45 (SQLite/D1), Zod 4.4, TypeScript 7, Vitest 4.

Spec: `docs/superpowers/specs/2026-07-17-marks-backend-design.md`.

## Global Constraints

Every task's requirements implicitly include this section.

- **Four fixed dimensions:** `impact` (int 1–4), `complexity` (int 1–4), `ownership` (enum `self-initiated` | `top-down` | `mixed`), `timeliness` (int 1–4). Same four used for self-ratings and reviewer ratings. The dimension type and ownership enum are single shared Zod definitions reused in both places.
- **Enums (exact string values):** ownership `self-initiated` | `top-down` | `mixed`; mark status `draft` | `submitted`; reviewer role `manager` | `peer`.
- **`email` is the canonical identity key.** Manager and peer references are emails (lazily linked to a profile if/when one exists). Never a profile FK.
- **`ownerEmail` denormalization:** every child table (`mark_peers`, `mark_tags`, `mark_evidence`, `mark_roadblocks`, `reviews`) carries `ownerEmail`, copied from the parent mark **on insert** and **never mutated** (ownership never transfers).
- **App-level cascade:** child rows are deleted explicitly in application code (a D1 batch, children before parent), NOT via SQLite `ON DELETE CASCADE` — D1 does not guarantee foreign-key enforcement is on.
- **Authorization (identity = Access `email` per request):** owner-only writes to a mark and its children; a mark is **readable** by its owner, by `mark.managerEmail`, by the owner's `profile.managerEmail`, or by any assigned peer; a **review** is writable only by an assigned manager/peer (their own row), never the owner, and reviewers never edit mark content.
- **`GET /api/marks`** returns each row **with its `tags` and `peers`**; `evidence`, `roadblocks`, `reviews` are detail-only (`GET /api/marks/:id`). **No pagination** — return all visible marks matching the filters.
- **Period:** `periodStart` is auto-derived on create from the **owner's** cadence and today, and is overridable.
- **Dev identity override (test affordance):** when `ACCESS_DEV_BYPASS === 'true'`, the `X-Dev-User-Email` request header overrides the identity email (falls back to `DEV_USER_EMAIL`). Guarded entirely by the dev-bypass branch — no effect in production.
- **Conventions:** `text` uuid PKs via `crypto.randomUUID()`; epoch-ms `integer` timestamps; snake_case DB columns; `ApiError`/`onError` for errors; validation failures → `ApiError(400, 'validation_error', 'Invalid request body')`. The `items` slice stays untouched.
- **Commands:** run per-package with pnpm filters. Tests: `pnpm --filter @moonmarks/api test` and `pnpm --filter @moonmarks/shared test`. Migration generation: `pnpm --filter @moonmarks/api db:generate`.

---

## File Structure

**`packages/shared/src/`** — split the single `index.ts` into focused schema modules, `index.ts` re-exports all:
- `dimensions.ts` — dimension/ownership/status/role primitives (new)
- `profile.ts` — `ProfileSchema`, `UpdateProfileSchema` (new)
- `mark.ts` — evidence/roadblock/peer, `CreateMarkSchema`, `MarkSchema`, `MarkSummarySchema`, `UpdateMarkSchema` (new)
- `review.ts` — `ReviewSchema`, `UpsertReviewSchema` (new)
- `item.ts` — existing item schemas moved here (new file, content unchanged)
- `index.ts` — re-export everything (modified)

**`apps/api/src/`**:
- `db/schema.ts` — add `profiles`, `marks`, `markPeers`, `markTags`, `markEvidence`, `markRoadblocks`, `reviews` (modified; `items` kept)
- `access.ts` — add `name` to identity + dev `X-Dev-User-Email` override (modified)
- `lib/period.ts` — `derivePeriodStart` (new)
- `lib/profile.ts` — `ensureProfile`, `getProfileByEmail`, `updateProfileByEmail` (new)
- `lib/authz.ts` — `canReadMark`, `resolveReviewerRole`, `visibleMarksWhere` (new)
- `lib/marks.ts` — mark data layer: create/get-detail/update/delete/list (new)
- `lib/reviews.ts` — `upsertReview` (new)
- `index.ts` — register profile/mark/review routes onto the chained expression (modified)

**`apps/api/test/`**: `period.test.ts`, `schema.test.ts`, `profile.test.ts`, `marks.test.ts`, `marks-list.test.ts`, `reviews.test.ts` (new). Existing `items.test.ts` unchanged.

---

### Task 1: Shared Zod schemas

**Files:**
- Create: `packages/shared/src/dimensions.ts`, `packages/shared/src/profile.ts`, `packages/shared/src/mark.ts`, `packages/shared/src/review.ts`, `packages/shared/src/item.ts`
- Modify: `packages/shared/src/index.ts`
- Test: `packages/shared/src/marks-schema.test.ts`

**Interfaces:**
- Produces: `DimensionSchema`, `OwnershipSchema` (`Ownership`), `StatusSchema` (`MarkStatus`), `RoleSchema` (`ReviewerRole`); `ProfileSchema`/`Profile`, `UpdateProfileSchema`/`UpdateProfile`; `EvidenceSchema`/`Evidence`, `RoadblockSchema`/`Roadblock`, `CreateMarkSchema`/`CreateMark`, `MarkSchema`/`Mark`, `MarkSummarySchema`/`MarkSummary`, `UpdateMarkSchema`/`UpdateMark`; `ReviewSchema`/`Review`, `UpsertReviewSchema`/`UpsertReview`. All re-exported from the package root.

- [ ] **Step 1: Write the failing test**

Create `packages/shared/src/marks-schema.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  CreateMarkSchema,
  OwnershipSchema,
  DimensionSchema,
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
    expect(
      CreateMarkSchema.safeParse({ ...base, evidence: [{ url: 'not-a-url' }] }).success,
    ).toBe(false);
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @moonmarks/shared test`
Expected: FAIL — modules/exports do not exist yet.

- [ ] **Step 3: Create `dimensions.ts`**

```ts
import * as z from 'zod';

export const DimensionSchema = z.number().int().min(1).max(4);
export const OwnershipSchema = z.enum(['self-initiated', 'top-down', 'mixed']);
export const StatusSchema = z.enum(['draft', 'submitted']);
export const RoleSchema = z.enum(['manager', 'peer']);

export type Ownership = z.infer<typeof OwnershipSchema>;
export type MarkStatus = z.infer<typeof StatusSchema>;
export type ReviewerRole = z.infer<typeof RoleSchema>;
```

- [ ] **Step 4: Create `profile.ts`**

```ts
import * as z from 'zod';

export const ProfileSchema = z.object({
  id: z.string(),
  email: z.email(),
  sub: z.string(),
  displayName: z.string().min(1).max(120),
  managerEmail: z.email().nullable(),
  cadenceAnchor: z.number().int(),
  cadenceIntervalDays: z.number().int().min(1).max(365),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});

export const UpdateProfileSchema = z.object({
  displayName: z.string().min(1).max(120).optional(),
  managerEmail: z.email().nullable().optional(),
  cadenceAnchor: z.number().int().optional(),
  cadenceIntervalDays: z.number().int().min(1).max(365).optional(),
});

export type Profile = z.infer<typeof ProfileSchema>;
export type UpdateProfile = z.infer<typeof UpdateProfileSchema>;
```

- [ ] **Step 5: Create `mark.ts`**

```ts
import * as z from 'zod';
import { DimensionSchema, OwnershipSchema, StatusSchema } from './dimensions';

export const EvidenceSchema = z.object({
  url: z.url(),
  label: z.string().max(120).optional(),
});

export const RoadblockSchema = z.object({
  description: z.string().min(1).max(500),
  url: z.url().optional(),
});

export const PeerSchema = z.object({ peerEmail: z.email() });

const ratings = {
  impact: DimensionSchema,
  complexity: DimensionSchema,
  ownership: OwnershipSchema,
  timeliness: DimensionSchema,
};

export const CreateMarkSchema = z.object({
  title: z.string().min(1).max(160),
  description: z.string().min(1).max(4000),
  ...ratings,
  managerEmail: z.email().nullable().optional(),
  periodStart: z.number().int().optional(),
  status: StatusSchema.default('draft'),
  tags: z.array(z.string().min(1).max(60)).default([]),
  peers: z.array(PeerSchema).default([]),
  evidence: z.array(EvidenceSchema).default([]),
  roadblocks: z.array(RoadblockSchema).default([]),
});

export const UpdateMarkSchema = CreateMarkSchema.partial();

// Summary row for the list route: mark columns + tags + peers (no evidence/roadblocks/reviews).
export const MarkSummarySchema = z.object({
  id: z.string(),
  ownerEmail: z.email(),
  title: z.string(),
  description: z.string(),
  ...ratings,
  managerEmail: z.email().nullable(),
  periodStart: z.number().int(),
  status: StatusSchema,
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
  tags: z.array(z.string()),
  peers: z.array(z.email()),
});

// Full detail row: summary + evidence/roadblocks (+ reviews, added by the review schema consumer).
export const MarkSchema = MarkSummarySchema.extend({
  evidence: z.array(EvidenceSchema),
  roadblocks: z.array(RoadblockSchema),
});

export type Evidence = z.infer<typeof EvidenceSchema>;
export type Roadblock = z.infer<typeof RoadblockSchema>;
export type CreateMark = z.infer<typeof CreateMarkSchema>;
export type UpdateMark = z.infer<typeof UpdateMarkSchema>;
export type MarkSummary = z.infer<typeof MarkSummarySchema>;
export type Mark = z.infer<typeof MarkSchema>;
```

- [ ] **Step 6: Create `review.ts`**

```ts
import * as z from 'zod';
import { DimensionSchema, OwnershipSchema, RoleSchema } from './dimensions';

export const UpsertReviewSchema = z.object({
  impact: DimensionSchema,
  complexity: DimensionSchema,
  ownership: OwnershipSchema,
  timeliness: DimensionSchema,
  comment: z.string().max(2000).optional(),
});

export const ReviewSchema = UpsertReviewSchema.extend({
  id: z.string(),
  markId: z.string(),
  ownerEmail: z.email(),
  reviewerEmail: z.email(),
  role: RoleSchema,
  reviewedAt: z.number().int(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});

export type UpsertReview = z.infer<typeof UpsertReviewSchema>;
export type Review = z.infer<typeof ReviewSchema>;
```

- [ ] **Step 7: Create `item.ts` (move existing item schemas verbatim)**

```ts
import * as z from 'zod';

export const CreateItemSchema = z.object({
  title: z.string().min(1).max(120),
  category: z.string().min(1).max(60),
  value: z.number().int().min(0),
});

export const ItemSchema = CreateItemSchema.extend({
  id: z.string(),
  createdAt: z.number().int(),
});

export type CreateItem = z.infer<typeof CreateItemSchema>;
export type Item = z.infer<typeof ItemSchema>;
```

- [ ] **Step 8: Replace `index.ts` with re-exports**

```ts
export * from './dimensions';
export * from './profile';
export * from './mark';
export * from './review';
export * from './item';
```

- [ ] **Step 9: Run tests to verify they pass**

Run: `pnpm --filter @moonmarks/shared test`
Expected: PASS (new suite + the existing `index.test.ts`, which still imports `CreateItemSchema`/`ItemSchema` from `./index`).

- [ ] **Step 10: Typecheck**

Run: `pnpm --filter @moonmarks/shared typecheck`
Expected: PASS.

- [ ] **Step 11: Commit**

```bash
git add packages/shared
git commit -m "feat(shared): profile, mark, review Zod schemas"
```

---

### Task 2: Drizzle schema + migration

**Files:**
- Modify: `apps/api/src/db/schema.ts`
- Create: `apps/api/drizzle/0001_*.sql` (generated)
- Test: `apps/api/test/schema.test.ts`

**Interfaces:**
- Consumes: nothing from earlier tasks (independent Drizzle tables).
- Produces: table objects `profiles`, `marks`, `markPeers`, `markTags`, `markEvidence`, `markRoadblocks`, `reviews` and their `$inferSelect`/`$inferInsert` types, imported by `lib/*` in later tasks.

- [ ] **Step 1: Write the failing test**

Create `apps/api/test/schema.test.ts` (uses the pool-workers D1 binding; migrations auto-applied by the setup file):

```ts
import { env } from 'cloudflare:workers';
import { drizzle } from 'drizzle-orm/d1';
import { eq } from 'drizzle-orm';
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @moonmarks/api test schema`
Expected: FAIL — tables don't exist / import errors.

- [ ] **Step 3: Append tables to `apps/api/src/db/schema.ts`**

Keep the existing `items` table; add the imports and the new tables:

```ts
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

// ... existing `items` table stays above ...

const uuid = () => crypto.randomUUID();

export const profiles = sqliteTable('profiles', {
  id: text('id').primaryKey().$defaultFn(uuid),
  email: text('email').notNull().unique(),
  sub: text('sub').notNull(),
  displayName: text('display_name').notNull(),
  managerEmail: text('manager_email'),
  cadenceAnchor: integer('cadence_anchor').notNull(),
  cadenceIntervalDays: integer('cadence_interval_days').notNull().default(14),
  createdAt: integer('created_at').notNull().$defaultFn(() => Date.now()),
  updatedAt: integer('updated_at').notNull().$defaultFn(() => Date.now()),
});

export const marks = sqliteTable(
  'marks',
  {
    id: text('id').primaryKey().$defaultFn(uuid),
    ownerEmail: text('owner_email').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    impact: integer('impact').notNull(),
    complexity: integer('complexity').notNull(),
    ownership: text('ownership').notNull(),
    timeliness: integer('timeliness').notNull(),
    managerEmail: text('manager_email'),
    periodStart: integer('period_start').notNull(),
    status: text('status').notNull().default('draft'),
    createdAt: integer('created_at').notNull().$defaultFn(() => Date.now()),
    updatedAt: integer('updated_at').notNull().$defaultFn(() => Date.now()),
  },
  (t) => [
    index('marks_owner_idx').on(t.ownerEmail),
    index('marks_manager_idx').on(t.managerEmail),
    index('marks_period_idx').on(t.periodStart),
  ],
);

export const markPeers = sqliteTable(
  'mark_peers',
  {
    id: text('id').primaryKey().$defaultFn(uuid),
    markId: text('mark_id').notNull().references(() => marks.id),
    ownerEmail: text('owner_email').notNull(),
    peerEmail: text('peer_email').notNull(),
  },
  (t) => [
    uniqueIndex('mark_peers_unq').on(t.markId, t.peerEmail),
    index('mark_peers_peer_idx').on(t.peerEmail),
  ],
);

export const markTags = sqliteTable(
  'mark_tags',
  {
    id: text('id').primaryKey().$defaultFn(uuid),
    markId: text('mark_id').notNull().references(() => marks.id),
    ownerEmail: text('owner_email').notNull(),
    tag: text('tag').notNull(),
  },
  (t) => [uniqueIndex('mark_tags_unq').on(t.markId, t.tag), index('mark_tags_tag_idx').on(t.tag)],
);

export const markEvidence = sqliteTable(
  'mark_evidence',
  {
    id: text('id').primaryKey().$defaultFn(uuid),
    markId: text('mark_id').notNull().references(() => marks.id),
    ownerEmail: text('owner_email').notNull(),
    url: text('url').notNull(),
    label: text('label'),
  },
  (t) => [index('mark_evidence_mark_idx').on(t.markId)],
);

export const markRoadblocks = sqliteTable(
  'mark_roadblocks',
  {
    id: text('id').primaryKey().$defaultFn(uuid),
    markId: text('mark_id').notNull().references(() => marks.id),
    ownerEmail: text('owner_email').notNull(),
    description: text('description').notNull(),
    url: text('url'),
  },
  (t) => [index('mark_roadblocks_mark_idx').on(t.markId)],
);

export const reviews = sqliteTable(
  'reviews',
  {
    id: text('id').primaryKey().$defaultFn(uuid),
    markId: text('mark_id').notNull().references(() => marks.id),
    ownerEmail: text('owner_email').notNull(),
    reviewerEmail: text('reviewer_email').notNull(),
    role: text('role').notNull(),
    impact: integer('impact').notNull(),
    complexity: integer('complexity').notNull(),
    ownership: text('ownership').notNull(),
    timeliness: integer('timeliness').notNull(),
    comment: text('comment'),
    reviewedAt: integer('reviewed_at').notNull(),
    createdAt: integer('created_at').notNull().$defaultFn(() => Date.now()),
    updatedAt: integer('updated_at').notNull().$defaultFn(() => Date.now()),
  },
  (t) => [
    uniqueIndex('reviews_unq').on(t.markId, t.reviewerEmail),
    index('reviews_reviewer_idx').on(t.reviewerEmail),
    index('reviews_owner_idx').on(t.ownerEmail),
  ],
);

export type ProfileRow = typeof profiles.$inferSelect;
export type NewProfileRow = typeof profiles.$inferInsert;
export type MarkRow = typeof marks.$inferSelect;
export type NewMarkRow = typeof marks.$inferInsert;
export type ReviewRow = typeof reviews.$inferSelect;
export type NewReviewRow = typeof reviews.$inferInsert;
```

- [ ] **Step 4: Generate the migration**

Run: `pnpm --filter @moonmarks/api db:generate`
Expected: a new `apps/api/drizzle/0001_*.sql` is written creating the seven tables + indexes. Do NOT hand-edit it.

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @moonmarks/api test schema`
Expected: PASS — the pool re-reads migrations from `drizzle/` and applies `0001`.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/db/schema.ts apps/api/drizzle
git commit -m "feat(api): profiles, marks, and child-table Drizzle schema + migration"
```

---

### Task 3: Period derivation helper

**Files:**
- Create: `apps/api/src/lib/period.ts`
- Test: `apps/api/test/period.test.ts`

**Interfaces:**
- Produces: `derivePeriodStart(anchor: number, intervalDays: number, now: number): number`.

- [ ] **Step 1: Write the failing test**

Create `apps/api/test/period.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { derivePeriodStart } from '../src/lib/period';

const DAY = 86_400_000;
const anchor = 1_700_000_000_000;

describe('derivePeriodStart', () => {
  it('returns the anchor at the anchor instant', () => {
    expect(derivePeriodStart(anchor, 14, anchor)).toBe(anchor);
  });
  it('stays in period 0 mid-interval', () => {
    expect(derivePeriodStart(anchor, 14, anchor + 5 * DAY)).toBe(anchor);
  });
  it('rolls to period 1 at exactly one interval', () => {
    expect(derivePeriodStart(anchor, 14, anchor + 14 * DAY)).toBe(anchor + 14 * DAY);
  });
  it('rolls to period 2 after ~30 days', () => {
    expect(derivePeriodStart(anchor, 14, anchor + 30 * DAY)).toBe(anchor + 28 * DAY);
  });
  it('handles dates before the anchor (negative period)', () => {
    expect(derivePeriodStart(anchor, 14, anchor - 1 * DAY)).toBe(anchor - 14 * DAY);
  });
  it('respects a custom interval', () => {
    expect(derivePeriodStart(anchor, 7, anchor + 8 * DAY)).toBe(anchor + 7 * DAY);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @moonmarks/api test period`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement `apps/api/src/lib/period.ts`**

```ts
// A mark belongs to one bi-weekly period identified by its start (epoch-ms),
// computed from the owner's cadence anchor + interval. Pure and deterministic.
export function derivePeriodStart(anchor: number, intervalDays: number, now: number): number {
  const intervalMs = intervalDays * 86_400_000;
  const n = Math.floor((now - anchor) / intervalMs);
  return anchor + n * intervalMs;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @moonmarks/api test period`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/lib/period.ts apps/api/test/period.test.ts
git commit -m "feat(api): period derivation helper"
```

---

### Task 4: Access identity (name + dev override), profile lib, and profile routes

**Files:**
- Modify: `apps/api/src/access.ts`
- Create: `apps/api/src/lib/profile.ts`
- Modify: `apps/api/src/index.ts`
- Test: `apps/api/test/profile.test.ts`

**Interfaces:**
- Consumes: `profiles` table (Task 2); `UpdateProfileSchema` (Task 1).
- Produces: `AccessIdentity` now has optional `name`; the dev `X-Dev-User-Email` override; `ensureProfile(db, identity)`, `getProfileByEmail(db, email)`, `updateProfileByEmail(db, email, patch)` in `lib/profile.ts`; routes `GET /api/me`, `GET /api/profile`, `PATCH /api/profile`.

- [ ] **Step 1: Write the failing test**

Create `apps/api/test/profile.test.ts`:

```ts
import { exports } from 'cloudflare:workers';
import { env } from 'cloudflare:workers';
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
    const p = (await res.json()) as { email: string; displayName: string; cadenceIntervalDays: number };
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
    const p = (await res.json()) as { displayName: string; managerEmail: string; cadenceIntervalDays: number };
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @moonmarks/api test profile`
Expected: FAIL — routes/helpers missing.

- [ ] **Step 3: Update `apps/api/src/access.ts`**

Add `name` to the identity and the dev override. Replace the `AccessIdentity` interface, `extractIdentity`, and the dev-bypass block:

```ts
export interface AccessIdentity {
  email: string;
  sub: string;
  name?: string;
}
```

```ts
function extractIdentity(payload: JWTPayload & { email?: unknown; name?: unknown }): AccessIdentity {
  const email = payload.email;
  const sub = payload.sub;
  if (typeof email !== 'string' || typeof sub !== 'string') {
    throw new ApiError(401, 'access_invalid', 'Access JWT missing email or sub');
  }
  return { email, sub, name: typeof payload.name === 'string' ? payload.name : undefined };
}
```

In `accessMiddleware`, replace the dev-bypass branch:

```ts
  // Dev bypass: ONLY when the var is literally "true" (set in .dev.vars).
  // The X-Dev-User-Email header lets tests/local dev impersonate any user so
  // owner/manager/peer authorization can be exercised. No effect in production
  // (this whole branch is gated on ACCESS_DEV_BYPASS === 'true').
  if (c.env.ACCESS_DEV_BYPASS === 'true') {
    const email = c.req.header('X-Dev-User-Email') ?? c.env.DEV_USER_EMAIL ?? 'dev@example.com';
    c.set('user', { email, sub: `dev-${email}` });
    await next();
    return;
  }
```

- [ ] **Step 4: Create `apps/api/src/lib/profile.ts`**

```ts
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { eq } from 'drizzle-orm';
import type { UpdateProfile } from '@moonmarks/shared';
import type { AccessIdentity } from '../access';
import { type ProfileRow, profiles } from '../db/schema';

type DB = DrizzleD1Database;

function defaultDisplayName(identity: AccessIdentity): string {
  if (identity.name && identity.name.trim().length > 0) return identity.name.trim();
  const localPart = identity.email.split('@')[0];
  return localPart && localPart.length > 0 ? localPart : identity.email;
}

// Upsert the caller's profile from Access identity. Row is created once (on
// first request); the display name / manager / cadence defaults only apply on
// insert. Returns the current row.
export async function ensureProfile(db: DB, identity: AccessIdentity): Promise<ProfileRow> {
  await db
    .insert(profiles)
    .values({
      email: identity.email,
      sub: identity.sub,
      displayName: defaultDisplayName(identity),
      cadenceAnchor: Date.now(),
    })
    .onConflictDoNothing({ target: profiles.email });
  const row = await getProfileByEmail(db, identity.email);
  if (!row) throw new Error('profile upsert failed');
  return row;
}

export async function getProfileByEmail(db: DB, email: string): Promise<ProfileRow | undefined> {
  const [row] = await db.select().from(profiles).where(eq(profiles.email, email)).limit(1);
  return row;
}

export async function updateProfileByEmail(
  db: DB,
  email: string,
  patch: UpdateProfile,
): Promise<ProfileRow | undefined> {
  const [row] = await db
    .update(profiles)
    .set({ ...patch, updatedAt: Date.now() })
    .where(eq(profiles.email, email))
    .returning();
  return row;
}
```

- [ ] **Step 5: Wire the routes in `apps/api/src/index.ts`**

Add imports at the top:

```ts
import { UpdateProfileSchema } from '@moonmarks/shared';
import { ensureProfile, getProfileByEmail, updateProfileByEmail } from './lib/profile';
```

Change `GET /api/me` to upsert, and append the profile routes to the chained `routes` expression (insert these before the `.get('/api/items'…)` links so the one chained expression is preserved):

```ts
  .get('/api/me', async (c) => {
    const db = drizzle(c.env.DB);
    const profile = await ensureProfile(db, c.get('user'));
    return c.json(profile);
  })
  .get('/api/profile', async (c) => {
    const db = drizzle(c.env.DB);
    const profile = await getProfileByEmail(db, c.get('user').email);
    if (!profile) throw new ApiError(404, 'not_found', 'Profile not found');
    return c.json(profile);
  })
  .patch(
    '/api/profile',
    zValidator('json', UpdateProfileSchema, (result) => {
      if (!result.success) throw new ApiError(400, 'validation_error', 'Invalid request body');
    }),
    async (c) => {
      const db = drizzle(c.env.DB);
      const updated = await updateProfileByEmail(db, c.get('user').email, c.req.valid('json'));
      if (!updated) throw new ApiError(404, 'not_found', 'Profile not found');
      return c.json(updated);
    },
  )
```

Note: the pre-existing `.get('/api/me', (c) => c.json(c.get('user')))` link is REPLACED by the async upsert version above.

- [ ] **Step 6: Run tests to verify they pass**

Run: `pnpm --filter @moonmarks/api test profile`
Expected: PASS. Then run the existing suite to confirm no regression: `pnpm --filter @moonmarks/api test` — items + schema + period + profile all green. (The `items.test.ts` `GET /api/me` assertion still holds: with no `X-Dev-User-Email` header the identity is `dev@example.com`, and the upserted profile still contains `email: 'dev@example.com'`.)

- [ ] **Step 7: Typecheck**

Run: `pnpm --filter @moonmarks/api typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/access.ts apps/api/src/lib/profile.ts apps/api/src/index.ts apps/api/test/profile.test.ts
git commit -m "feat(api): profile upsert + routes; dev identity override"
```

---

### Task 5: Authorization helper + mark create/detail/delete

**Files:**
- Create: `apps/api/src/lib/authz.ts`, `apps/api/src/lib/marks.ts`
- Modify: `apps/api/src/index.ts`
- Test: `apps/api/test/marks.test.ts`

**Interfaces:**
- Consumes: `derivePeriodStart` (T3); `ensureProfile`/`getProfileByEmail` (T4); schema tables (T2); `CreateMarkSchema`, `Mark` (T1).
- Produces:
  - `lib/authz.ts`: `canReadMark(db, mark, requesterEmail): Promise<boolean>`; `resolveReviewerRole(db, mark, requesterEmail): Promise<'manager' | 'peer' | null>`.
  - `lib/marks.ts`: `createMark(db, ownerEmail, input, now)`, `getMarkDetail(db, id)`, `deleteMark(db, id)` (app-level child cascade). `getMarkDetail` returns the full `Mark` shape plus a `reviews` array (empty until Task 8 adds the write path).
  - Routes `POST /api/marks`, `GET /api/marks/:id`, `DELETE /api/marks/:id`.

- [ ] **Step 1: Write the failing test**

Create `apps/api/test/marks.test.ts`:

```ts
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
  for (const t of ['reviews', 'mark_roadblocks', 'mark_evidence', 'mark_tags', 'mark_peers', 'marks', 'profiles'])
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

    const { results } = await env.DB.prepare(
      'SELECT owner_email FROM mark_tags WHERE mark_id = ?',
    )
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

    const { results } = await env.DB.prepare('SELECT COUNT(*) AS n FROM mark_tags WHERE mark_id = ?')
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
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @moonmarks/api test marks`
Expected: FAIL — routes/helpers missing.

- [ ] **Step 3: Create `apps/api/src/lib/authz.ts`**

```ts
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { and, eq } from 'drizzle-orm';
import { type MarkRow, markPeers, profiles } from '../db/schema';

type DB = DrizzleD1Database;

async function isPeer(db: DB, markId: string, email: string): Promise<boolean> {
  const [row] = await db
    .select({ id: markPeers.id })
    .from(markPeers)
    .where(and(eq(markPeers.markId, markId), eq(markPeers.peerEmail, email)))
    .limit(1);
  return Boolean(row);
}

async function ownersManagerEmail(db: DB, ownerEmail: string): Promise<string | null> {
  const [row] = await db
    .select({ managerEmail: profiles.managerEmail })
    .from(profiles)
    .where(eq(profiles.email, ownerEmail))
    .limit(1);
  return row?.managerEmail ?? null;
}

// A mark is readable by: its owner, the manager named on the mark, the owner's
// profile manager, or any assigned peer.
export async function canReadMark(db: DB, mark: MarkRow, requesterEmail: string): Promise<boolean> {
  if (requesterEmail === mark.ownerEmail) return true;
  if (mark.managerEmail && requesterEmail === mark.managerEmail) return true;
  if (requesterEmail === (await ownersManagerEmail(db, mark.ownerEmail))) return true;
  return isPeer(db, mark.id, requesterEmail);
}

// The requester's review role for a mark, or null if they may not review it.
export async function resolveReviewerRole(
  db: DB,
  mark: MarkRow,
  requesterEmail: string,
): Promise<'manager' | 'peer' | null> {
  if (requesterEmail === mark.ownerEmail) return null; // owners never review their own mark
  if (mark.managerEmail && requesterEmail === mark.managerEmail) return 'manager';
  if (requesterEmail === (await ownersManagerEmail(db, mark.ownerEmail))) return 'manager';
  if (await isPeer(db, mark.id, requesterEmail)) return 'peer';
  return null;
}
```

- [ ] **Step 4: Create `apps/api/src/lib/marks.ts`**

```ts
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { eq } from 'drizzle-orm';
import type { CreateMark, Mark, Review } from '@moonmarks/shared';
import {
  type MarkRow,
  markEvidence,
  markPeers,
  markRoadblocks,
  marks,
  markTags,
  reviews,
} from '../db/schema';
import { getProfileByEmail } from './profile';
import { derivePeriodStart } from './period';

type DB = DrizzleD1Database;

function toReview(r: typeof reviews.$inferSelect): Review {
  return {
    id: r.id,
    markId: r.markId,
    ownerEmail: r.ownerEmail,
    reviewerEmail: r.reviewerEmail,
    role: r.role as Review['role'],
    impact: r.impact,
    complexity: r.complexity,
    ownership: r.ownership as Review['ownership'],
    timeliness: r.timeliness,
    comment: r.comment ?? undefined,
    reviewedAt: r.reviewedAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

async function assembleDetail(db: DB, row: MarkRow): Promise<Mark & { reviews: Review[] }> {
  const [tags, peers, evidence, roadblocks, reviewRows] = await Promise.all([
    db.select().from(markTags).where(eq(markTags.markId, row.id)).all(),
    db.select().from(markPeers).where(eq(markPeers.markId, row.id)).all(),
    db.select().from(markEvidence).where(eq(markEvidence.markId, row.id)).all(),
    db.select().from(markRoadblocks).where(eq(markRoadblocks.markId, row.id)).all(),
    db.select().from(reviews).where(eq(reviews.markId, row.id)).all(),
  ]);
  return {
    id: row.id,
    ownerEmail: row.ownerEmail,
    title: row.title,
    description: row.description,
    impact: row.impact,
    complexity: row.complexity,
    ownership: row.ownership as Mark['ownership'],
    timeliness: row.timeliness,
    managerEmail: row.managerEmail,
    periodStart: row.periodStart,
    status: row.status as Mark['status'],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    tags: tags.map((t) => t.tag),
    peers: peers.map((p) => p.peerEmail),
    evidence: evidence.map((e) => ({ url: e.url, label: e.label ?? undefined })),
    roadblocks: roadblocks.map((r) => ({ description: r.description, url: r.url ?? undefined })),
    reviews: reviewRows.map(toReview),
  };
}

// Insert children for a mark, denormalizing ownerEmail onto each child row.
function childInserts(db: DB, markId: string, ownerEmail: string, input: CreateMark) {
  const stmts: unknown[] = [];
  if (input.tags.length)
    stmts.push(db.insert(markTags).values(input.tags.map((tag) => ({ markId, ownerEmail, tag }))));
  if (input.peers.length)
    stmts.push(
      db.insert(markPeers).values(input.peers.map((p) => ({ markId, ownerEmail, peerEmail: p.peerEmail }))),
    );
  if (input.evidence.length)
    stmts.push(
      db.insert(markEvidence).values(
        input.evidence.map((e) => ({ markId, ownerEmail, url: e.url, label: e.label ?? null })),
      ),
    );
  if (input.roadblocks.length)
    stmts.push(
      db.insert(markRoadblocks).values(
        input.roadblocks.map((r) => ({ markId, ownerEmail, description: r.description, url: r.url ?? null })),
      ),
    );
  return stmts as ReturnType<typeof db.insert>[];
}

export async function createMark(
  db: DB,
  ownerEmail: string,
  input: CreateMark,
  now: number,
): Promise<Mark & { reviews: Review[] }> {
  const profile = await getProfileByEmail(db, ownerEmail);
  const periodStart =
    input.periodStart ??
    derivePeriodStart(profile?.cadenceAnchor ?? now, profile?.cadenceIntervalDays ?? 14, now);
  const managerEmail = input.managerEmail ?? profile?.managerEmail ?? null;

  const [row] = await db
    .insert(marks)
    .values({
      ownerEmail,
      title: input.title,
      description: input.description,
      impact: input.impact,
      complexity: input.complexity,
      ownership: input.ownership,
      timeliness: input.timeliness,
      managerEmail,
      periodStart,
      status: input.status,
    })
    .returning();

  const inserts = childInserts(db, row.id, ownerEmail, input);
  if (inserts.length) await db.batch(inserts as [Parameters<DB['batch']>[0][number], ...unknown[]] & never);
  return assembleDetail(db, row);
}

export async function getMarkRow(db: DB, id: string): Promise<MarkRow | undefined> {
  const [row] = await db.select().from(marks).where(eq(marks.id, id)).limit(1);
  return row;
}

export async function getMarkDetail(db: DB, row: MarkRow): Promise<Mark & { reviews: Review[] }> {
  return assembleDetail(db, row);
}

// App-level cascade: delete children first, then the mark, in one D1 batch.
export async function deleteMark(db: DB, id: string): Promise<void> {
  await db.batch([
    db.delete(reviews).where(eq(reviews.markId, id)),
    db.delete(markTags).where(eq(markTags.markId, id)),
    db.delete(markPeers).where(eq(markPeers.markId, id)),
    db.delete(markEvidence).where(eq(markEvidence.markId, id)),
    db.delete(markRoadblocks).where(eq(markRoadblocks.markId, id)),
    db.delete(marks).where(eq(marks.id, id)),
  ]);
}
```

> **Implementer note:** `db.batch()` typing in drizzle-d1 is strict (a non-empty tuple). If the `childInserts` cast fights you, the acceptable fallback is to `await` the child inserts sequentially instead of batching them — D1 statements still run on the same connection. Keep the `deleteMark` batch as-is (fixed 6-statement tuple). Do NOT reach for SQLite `ON DELETE CASCADE`.

- [ ] **Step 5: Wire routes in `apps/api/src/index.ts`**

Add imports:

```ts
import { CreateMarkSchema } from '@moonmarks/shared';
import { canReadMark } from './lib/authz';
import { createMark, deleteMark, getMarkDetail, getMarkRow } from './lib/marks';
```

Append to the chained `routes` expression:

```ts
  .post(
    '/api/marks',
    zValidator('json', CreateMarkSchema, (result) => {
      if (!result.success) throw new ApiError(400, 'validation_error', 'Invalid request body');
    }),
    async (c) => {
      const db = drizzle(c.env.DB);
      const mark = await createMark(db, c.get('user').email, c.req.valid('json'), Date.now());
      return c.json(mark, 201);
    },
  )
  .get('/api/marks/:id', async (c) => {
    const db = drizzle(c.env.DB);
    const row = await getMarkRow(db, c.req.param('id'));
    // 404 (not 403) for unreadable marks so existence isn't leaked.
    if (!row || !(await canReadMark(db, row, c.get('user').email)))
      throw new ApiError(404, 'not_found', 'Mark not found');
    return c.json(await getMarkDetail(db, row));
  })
  .delete('/api/marks/:id', async (c) => {
    const db = drizzle(c.env.DB);
    const row = await getMarkRow(db, c.req.param('id'));
    if (!row || row.ownerEmail !== c.get('user').email)
      throw new ApiError(404, 'not_found', 'Mark not found');
    await deleteMark(db, row.id);
    return c.json({ id: row.id });
  })
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `pnpm --filter @moonmarks/api test marks`
Expected: PASS.

- [ ] **Step 7: Typecheck**

Run: `pnpm --filter @moonmarks/api typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/lib/authz.ts apps/api/src/lib/marks.ts apps/api/src/index.ts apps/api/test/marks.test.ts
git commit -m "feat(api): mark create/detail/delete with read authorization"
```

---

### Task 6: Mark update (PATCH)

**Files:**
- Modify: `apps/api/src/lib/marks.ts`, `apps/api/src/index.ts`
- Test: `apps/api/test/marks.test.ts` (add an `update` describe block)

**Interfaces:**
- Consumes: `UpdateMarkSchema`/`UpdateMark` (T1); the mark data layer (T5).
- Produces: `updateMark(db, row, patch)` — owner update; scalar fields patched; any provided child array (`tags`/`peers`/`evidence`/`roadblocks`) is **replaced wholesale** (delete-then-insert, re-denormalizing `ownerEmail`); route `PATCH /api/marks/:id`.

- [ ] **Step 1: Write the failing test**

Add to `apps/api/test/marks.test.ts`:

```ts
describe('marks update', () => {
  it('owner patches scalars and replaces tags; non-owner cannot patch', async () => {
    await createOwnerWithManager();
    const created = await api('/api/marks', OWNER, { method: 'POST', body: JSON.stringify(body) });
    const { id } = (await created.json()) as { id: string };

    // Manager may read but not patch.
    expect(
      (await api(`/api/marks/${id}`, MANAGER, { method: 'PATCH', body: JSON.stringify({ impact: 1 }) }))
        .status,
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @moonmarks/api test marks`
Expected: FAIL on the new `update` block — `PATCH /api/marks/:id` not defined.

- [ ] **Step 3: Add `updateMark` to `apps/api/src/lib/marks.ts`**

```ts
import type { UpdateMark } from '@moonmarks/shared';

// Owner update. Scalar fields are patched when present; any child array that is
// present in the patch replaces that child table wholesale (delete-then-insert),
// re-denormalizing ownerEmail. Absent arrays are left untouched.
export async function updateMark(
  db: DB,
  row: MarkRow,
  patch: UpdateMark,
): Promise<Mark & { reviews: Review[] }> {
  const scalars: Partial<typeof marks.$inferInsert> = { updatedAt: Date.now() };
  if (patch.title !== undefined) scalars.title = patch.title;
  if (patch.description !== undefined) scalars.description = patch.description;
  if (patch.impact !== undefined) scalars.impact = patch.impact;
  if (patch.complexity !== undefined) scalars.complexity = patch.complexity;
  if (patch.ownership !== undefined) scalars.ownership = patch.ownership;
  if (patch.timeliness !== undefined) scalars.timeliness = patch.timeliness;
  if (patch.managerEmail !== undefined) scalars.managerEmail = patch.managerEmail;
  if (patch.periodStart !== undefined) scalars.periodStart = patch.periodStart;
  if (patch.status !== undefined) scalars.status = patch.status;
  await db.update(marks).set(scalars).where(eq(marks.id, row.id));

  const owner = row.ownerEmail;
  if (patch.tags !== undefined) {
    await db.delete(markTags).where(eq(markTags.markId, row.id));
    if (patch.tags.length)
      await db.insert(markTags).values(patch.tags.map((tag) => ({ markId: row.id, ownerEmail: owner, tag })));
  }
  if (patch.peers !== undefined) {
    await db.delete(markPeers).where(eq(markPeers.markId, row.id));
    if (patch.peers.length)
      await db
        .insert(markPeers)
        .values(patch.peers.map((p) => ({ markId: row.id, ownerEmail: owner, peerEmail: p.peerEmail })));
  }
  if (patch.evidence !== undefined) {
    await db.delete(markEvidence).where(eq(markEvidence.markId, row.id));
    if (patch.evidence.length)
      await db
        .insert(markEvidence)
        .values(patch.evidence.map((e) => ({ markId: row.id, ownerEmail: owner, url: e.url, label: e.label ?? null })));
  }
  if (patch.roadblocks !== undefined) {
    await db.delete(markRoadblocks).where(eq(markRoadblocks.markId, row.id));
    if (patch.roadblocks.length)
      await db
        .insert(markRoadblocks)
        .values(
          patch.roadblocks.map((r) => ({ markId: row.id, ownerEmail: owner, description: r.description, url: r.url ?? null })),
        );
  }

  const fresh = await getMarkRow(db, row.id);
  return assembleDetail(db, fresh ?? row);
}
```

- [ ] **Step 4: Wire the route in `apps/api/src/index.ts`**

Add to imports: `UpdateMarkSchema` (from `@moonmarks/shared`) and `updateMark` (from `./lib/marks`). Append to the chained `routes`:

```ts
  .patch(
    '/api/marks/:id',
    zValidator('json', UpdateMarkSchema, (result) => {
      if (!result.success) throw new ApiError(400, 'validation_error', 'Invalid request body');
    }),
    async (c) => {
      const db = drizzle(c.env.DB);
      const row = await getMarkRow(db, c.req.param('id'));
      if (!row || row.ownerEmail !== c.get('user').email)
        throw new ApiError(404, 'not_found', 'Mark not found');
      return c.json(await updateMark(db, row, c.req.valid('json')));
    },
  )
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @moonmarks/api test marks`
Expected: PASS (create/detail/delete + update blocks).

- [ ] **Step 6: Typecheck & commit**

Run: `pnpm --filter @moonmarks/api typecheck` → PASS.

```bash
git add apps/api/src/lib/marks.ts apps/api/src/index.ts apps/api/test/marks.test.ts
git commit -m "feat(api): mark update with wholesale child-array replace"
```

---

### Task 7: Mark list — visibility filter + sort/filter/search

**Files:**
- Modify: `apps/api/src/lib/authz.ts` (add `visibleMarksWhere`), `apps/api/src/lib/marks.ts` (add `listMarks`), `apps/api/src/index.ts`
- Test: `apps/api/test/marks-list.test.ts`

**Interfaces:**
- Consumes: schema tables (T2); `MarkSummary` (T1); visibility rules (T5).
- Produces:
  - `visibleMarksWhere(requesterEmail)` → a Drizzle `SQL` predicate selecting marks the requester may read (owner OR mark.managerEmail OR owner's-profile-manager OR peer).
  - `listMarks(db, requesterEmail, opts)` → `MarkSummary[]` (each row includes `tags` + `peers`, batch-loaded), honoring `status`, `tag`, `period`, `owner` filters, `q` search, and `sort`/`order`.
  - Route `GET /api/marks`.

- [ ] **Step 1: Write the failing test**

Create `apps/api/test/marks-list.test.ts`:

```ts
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
  for (const t of ['reviews', 'mark_roadblocks', 'mark_evidence', 'mark_tags', 'mark_peers', 'marks', 'profiles'])
    await env.DB.prepare(`DELETE FROM ${t}`).run();
  await api('/api/me', OWNER);
  await api('/api/profile', OWNER, { method: 'PATCH', body: JSON.stringify({ managerEmail: MANAGER }) });
});

async function seed() {
  await api('/api/marks', OWNER, {
    method: 'POST',
    body: markBody({ title: 'Alpha infra', tags: ['infra'], peers: [{ peerEmail: PEER }], status: 'submitted' }),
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
    expect(((await (await api('/api/marks', 'nobody@example.com')).json()) as unknown[]).length).toBe(0);
  });

  it('filters by status and tag, and searches title/description', async () => {
    await seed();
    expect(((await (await api('/api/marks?status=submitted', OWNER)).json()) as unknown[]).length).toBe(1);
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
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @moonmarks/api test marks-list`
Expected: FAIL — `GET /api/marks` not defined.

- [ ] **Step 3: Add `visibleMarksWhere` to `apps/api/src/lib/authz.ts`**

```ts
import { inArray, or, type SQL } from 'drizzle-orm';
import { marks } from '../db/schema';

// SQL predicate: marks the requester may read.
export function visibleMarksWhere(db: DB, requesterEmail: string): SQL {
  const peerMarkIds = db
    .select({ id: markPeers.markId })
    .from(markPeers)
    .where(eq(markPeers.peerEmail, requesterEmail));
  const managedOwners = db
    .select({ email: profiles.email })
    .from(profiles)
    .where(eq(profiles.managerEmail, requesterEmail));
  return or(
    eq(marks.ownerEmail, requesterEmail),
    eq(marks.managerEmail, requesterEmail),
    inArray(marks.ownerEmail, managedOwners),
    inArray(marks.id, peerMarkIds),
  ) as SQL;
}
```

> Merge the new imports (`inArray`, `or`, `SQL`, `marks`) with the existing `authz.ts` imports rather than duplicating the import lines.

- [ ] **Step 4: Add `listMarks` to `apps/api/src/lib/marks.ts`**

```ts
import { and, asc, desc, inArray, like, type SQL } from 'drizzle-orm';
import type { MarkSummary } from '@moonmarks/shared';
import { visibleMarksWhere } from './authz';

export interface ListOpts {
  status?: string;
  tag?: string;
  period?: number;
  owner?: string;
  q?: string;
  sort?: string;
  order?: 'asc' | 'desc';
}

const SORTABLE: Record<string, (typeof marks)['_']['columns'][keyof (typeof marks)['_']['columns']]> = {
  createdAt: marks.createdAt,
  periodStart: marks.periodStart,
  impact: marks.impact,
  complexity: marks.complexity,
  timeliness: marks.timeliness,
};

export async function listMarks(db: DB, requesterEmail: string, opts: ListOpts): Promise<MarkSummary[]> {
  const conditions: SQL[] = [visibleMarksWhere(db, requesterEmail)];
  if (opts.status) conditions.push(eq(marks.status, opts.status));
  if (opts.owner) conditions.push(eq(marks.ownerEmail, opts.owner));
  if (opts.period !== undefined) conditions.push(eq(marks.periodStart, opts.period));
  if (opts.q) {
    const term = `%${opts.q.toLowerCase()}%`;
    conditions.push(
      or(like(sqlLower(marks.title), term), like(sqlLower(marks.description), term)) as SQL,
    );
  }
  if (opts.tag) {
    const tagged = db.select({ id: markTags.markId }).from(markTags).where(eq(markTags.tag, opts.tag));
    conditions.push(inArray(marks.id, tagged));
  }

  const sortCol = (opts.sort && SORTABLE[opts.sort]) || marks.createdAt;
  const dir = opts.order === 'asc' ? asc : desc;
  const rows = await db
    .select()
    .from(marks)
    .where(and(...conditions))
    .orderBy(dir(sortCol))
    .all();

  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [tagRows, peerRows] = await Promise.all([
    db.select().from(markTags).where(inArray(markTags.markId, ids)).all(),
    db.select().from(markPeers).where(inArray(markPeers.markId, ids)).all(),
  ]);
  const tagsByMark = groupBy(tagRows, (t) => t.markId, (t) => t.tag);
  const peersByMark = groupBy(peerRows, (p) => p.markId, (p) => p.peerEmail);

  return rows.map((row) => ({
    id: row.id,
    ownerEmail: row.ownerEmail,
    title: row.title,
    description: row.description,
    impact: row.impact,
    complexity: row.complexity,
    ownership: row.ownership as MarkSummary['ownership'],
    timeliness: row.timeliness,
    managerEmail: row.managerEmail,
    periodStart: row.periodStart,
    status: row.status as MarkSummary['status'],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    tags: tagsByMark.get(row.id) ?? [],
    peers: peersByMark.get(row.id) ?? [],
  }));
}

function groupBy<T, V>(rows: T[], key: (r: T) => string, val: (r: T) => V): Map<string, V[]> {
  const m = new Map<string, V[]>();
  for (const r of rows) {
    const k = key(r);
    (m.get(k) ?? m.set(k, []).get(k)!).push(val(r));
  }
  return m;
}
```

Add a tiny case-insensitive helper near the top of `marks.ts` (SQLite `LIKE` is case-insensitive for ASCII by default, but lowering both sides is explicit and safe):

```ts
import { sql } from 'drizzle-orm';
const sqlLower = (col: SQL | (typeof marks.title)) => sql`lower(${col})`;
```

> **Implementer note:** merge all new imports into the existing `marks.ts` import lines (`eq`, `and`, `or` already imported in earlier tasks — don't duplicate). If the `SORTABLE` column-type annotation is awkward under TS 7, type it as `Record<string, SQL | AnySQLiteColumn>` (import `AnySQLiteColumn` from `drizzle-orm/sqlite-core`).

- [ ] **Step 5: Wire the route in `apps/api/src/index.ts`**

Add `listMarks` to the `./lib/marks` import. Append to the chained `routes` (place it before `/api/marks/:id` so the static path isn't shadowed — Hono matches in registration order):

```ts
  .get('/api/marks', async (c) => {
    const db = drizzle(c.env.DB);
    const q = c.req.query();
    const periodRaw = q.period;
    const period = periodRaw !== undefined ? Number(periodRaw) : undefined;
    const marksList = await listMarks(db, c.get('user').email, {
      status: q.status,
      tag: q.tag,
      period: period !== undefined && Number.isFinite(period) ? period : undefined,
      owner: q.owner,
      q: q.q,
      sort: q.sort,
      order: q.order === 'asc' ? 'asc' : q.order === 'desc' ? 'desc' : undefined,
    });
    return c.json(marksList);
  })
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `pnpm --filter @moonmarks/api test marks-list`
Expected: PASS. Then `pnpm --filter @moonmarks/api test` — full suite green.

- [ ] **Step 7: Typecheck & commit**

Run: `pnpm --filter @moonmarks/api typecheck` → PASS.

```bash
git add apps/api/src/lib/authz.ts apps/api/src/lib/marks.ts apps/api/src/index.ts apps/api/test/marks-list.test.ts
git commit -m "feat(api): marks list with visibility filter, sort/filter/search"
```

---

### Task 8: Reviews — upsert with role derivation

**Files:**
- Create: `apps/api/src/lib/reviews.ts`
- Modify: `apps/api/src/index.ts`
- Test: `apps/api/test/reviews.test.ts`

**Interfaces:**
- Consumes: `resolveReviewerRole` (T5); `getMarkRow`/`getMarkDetail` (T5); `UpsertReviewSchema`/`Review` (T1); `reviews` table (T2).
- Produces: `upsertReview(db, mark, reviewerEmail, role, input, now)` → the stored `Review`; route `PUT /api/marks/:id/review`. `GET /api/marks/:id` now surfaces populated `reviews`.

- [ ] **Step 1: Write the failing test**

Create `apps/api/test/reviews.test.ts`:

```ts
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

const review = { impact: 3, complexity: 4, ownership: 'top-down', timeliness: 2, comment: 'Solid.' };

async function makeMark() {
  await api('/api/me', OWNER);
  await api('/api/profile', OWNER, { method: 'PATCH', body: JSON.stringify({ managerEmail: MANAGER }) });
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
  for (const t of ['reviews', 'mark_roadblocks', 'mark_evidence', 'mark_tags', 'mark_peers', 'marks', 'profiles'])
    await env.DB.prepare(`DELETE FROM ${t}`).run();
});

describe('PUT /api/marks/:id/review', () => {
  it('manager submits a review with role=manager; it appears on the detail', async () => {
    const { id } = await makeMark();
    const res = await api(`/api/marks/${id}/review`, MANAGER, { method: 'PUT', body: JSON.stringify(review) });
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
    const { results } = await env.DB.prepare('SELECT COUNT(*) AS n, MAX(impact) AS mi FROM reviews WHERE mark_id = ?')
      .bind(id)
      .all();
    expect((results[0] as { n: number }).n).toBe(1);
    expect((results[0] as { mi: number }).mi).toBe(1);
  });

  it('the owner cannot review their own mark (403)', async () => {
    const { id } = await makeMark();
    const res = await api(`/api/marks/${id}/review`, OWNER, { method: 'PUT', body: JSON.stringify(review) });
    expect(res.status).toBe(403);
  });

  it('a stranger cannot review (403)', async () => {
    const { id } = await makeMark();
    const res = await api(`/api/marks/${id}/review`, STRANGER, { method: 'PUT', body: JSON.stringify(review) });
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @moonmarks/api test reviews`
Expected: FAIL — route/helper missing.

- [ ] **Step 3: Create `apps/api/src/lib/reviews.ts`**

```ts
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { and, eq } from 'drizzle-orm';
import type { Review, UpsertReview } from '@moonmarks/shared';
import { type MarkRow, reviews } from '../db/schema';

type DB = DrizzleD1Database;

export async function upsertReview(
  db: DB,
  mark: MarkRow,
  reviewerEmail: string,
  role: 'manager' | 'peer',
  input: UpsertReview,
  now: number,
): Promise<Review> {
  await db
    .insert(reviews)
    .values({
      markId: mark.id,
      ownerEmail: mark.ownerEmail,
      reviewerEmail,
      role,
      impact: input.impact,
      complexity: input.complexity,
      ownership: input.ownership,
      timeliness: input.timeliness,
      comment: input.comment ?? null,
      reviewedAt: now,
    })
    .onConflictDoUpdate({
      target: [reviews.markId, reviews.reviewerEmail],
      set: {
        role,
        impact: input.impact,
        complexity: input.complexity,
        ownership: input.ownership,
        timeliness: input.timeliness,
        comment: input.comment ?? null,
        reviewedAt: now,
        updatedAt: now,
      },
    });

  const [r] = await db
    .select()
    .from(reviews)
    .where(and(eq(reviews.markId, mark.id), eq(reviews.reviewerEmail, reviewerEmail)))
    .limit(1);
  return {
    id: r.id,
    markId: r.markId,
    ownerEmail: r.ownerEmail,
    reviewerEmail: r.reviewerEmail,
    role: r.role as Review['role'],
    impact: r.impact,
    complexity: r.complexity,
    ownership: r.ownership as Review['ownership'],
    timeliness: r.timeliness,
    comment: r.comment ?? undefined,
    reviewedAt: r.reviewedAt,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}
```

- [ ] **Step 4: Wire the route in `apps/api/src/index.ts`**

Add imports:

```ts
import { UpsertReviewSchema } from '@moonmarks/shared';
import { resolveReviewerRole } from './lib/authz';
import { upsertReview } from './lib/reviews';
```

Append to the chained `routes`:

```ts
  .put(
    '/api/marks/:id/review',
    zValidator('json', UpsertReviewSchema, (result) => {
      if (!result.success) throw new ApiError(400, 'validation_error', 'Invalid request body');
    }),
    async (c) => {
      const db = drizzle(c.env.DB);
      const row = await getMarkRow(db, c.req.param('id'));
      if (!row) throw new ApiError(404, 'not_found', 'Mark not found');
      const role = await resolveReviewerRole(db, row, c.get('user').email);
      if (!role) throw new ApiError(403, 'forbidden', 'Not allowed to review this mark');
      const saved = await upsertReview(db, row, c.get('user').email, role, c.req.valid('json'), Date.now());
      return c.json(saved);
    },
  )
```

> `resolveReviewerRole` is already exported from `authz.ts` (Task 5); ensure it's in the `./lib/authz` import list alongside `canReadMark`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @moonmarks/api test reviews`
Expected: PASS.

- [ ] **Step 6: Full verify + commit**

Run the whole workspace to confirm no regressions:

Run: `pnpm test` (all packages) and `pnpm typecheck`
Expected: PASS across `shared` + `api` (and existing `tokens`/`web` unaffected).

```bash
git add apps/api/src/lib/reviews.ts apps/api/src/index.ts apps/api/test/reviews.test.ts
git commit -m "feat(api): reviewer assessment upsert (PUT /api/marks/:id/review)"
```

---

## Self-Review

**Spec coverage:**
- profiles table + upsert-on-auth + editable display name → Task 4 ✓
- manager assignment (profile default + per-mark override) → Tasks 4, 5 ✓
- bi-weekly cadence in profile + period derivation (auto, overridable) → Tasks 2, 3, 5 ✓
- four fixed dimensions (int 1–4 + ownership enum) reused self + reviewer → Tasks 1, 2, 8 ✓
- marks CRUD via form payload → Tasks 5, 6 ✓
- tags / evidence / roadblocks / peers as arrays, `ownerEmail` denormalized + immutable → Tasks 1, 2, 5, 6 ✓
- reviews (manager/peer, own row, role derived, all-four required, comment) → Tasks 1, 2, 8 ✓
- authorization matrix (owner-write; manager/peer read; reviewer-write) → Tasks 5, 7, 8 ✓
- list with sort/filter/search + tags/peers on rows + no pagination → Task 7 ✓
- app-level cascade (no SQLite ON DELETE CASCADE) → Tasks 5, 6, 8 ✓
- typed `AppType` preserved via one chained expression → Tasks 4–8 ✓
- Vitest + D1 coverage of all of the above → every task ✓

**Type consistency:** `Mark`/`MarkSummary`/`Review` shapes in `@moonmarks/shared` (Task 1) match the `assembleDetail`/`listMarks`/`upsertReview` return objects (Tasks 5–8). `resolveReviewerRole` returns `'manager' | 'peer' | null`, consumed by the review route (Task 8). `ownership`/`status`/`role` are stored as `text` and cast back to the shared enum types on read.

**Placeholder scan:** none — every code step carries complete code; the two implementer notes (`db.batch` typing fallback; `SORTABLE` annotation) name concrete, allowed alternatives rather than deferring work.

**Known deviation from spec (flag for reviewer/human):** the plan adds a **dev-only `X-Dev-User-Email` override** to `access.ts` (Task 4), where the spec said "dev bypass unchanged." It is required to exercise the owner/manager/peer authorization matrix in tests and is inert in production. Recorded in Global Constraints.
