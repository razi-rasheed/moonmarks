# Marks Backend — Core Data Model & API (Design)

> **Sub-project M0 + M1 (backend only).** This is the first cycle of the
> moonmarks self-evaluation platform: the D1 schema, migrations, shared Zod
> schemas, Access identity persistence, and Hono API for **profiles** and
> **marks**. No web UI, visualization, AI feedback, or MCP server — those are
> later cycles that consume this API.

## Purpose

A lightweight, bi-weekly self-evaluation tool. Each employee logs their key
achievements ("**marks**") and rates each on four dimensions. Managers and
assigned peers add their own assessment of the same mark. The result is a
running, structured achievement record per employee, so the performance-review
cycle draws on real evidence instead of six-month recall.

This cycle delivers the backend spine only: a fully typed, fully tested API,
verifiable via Vitest + D1 with no frontend.

## Scope

**In scope:** `profiles` + `marks` data model, all child tables, period
derivation, row-level authorization, reviewer assessments, and the Hono routes
(with a typed `AppType`) covering profile management and full mark CRUD +
sort/filter/search.

**Out of scope (later cycles):** web UI, visualization/dashboards, in-app AI
feedback, MCP server, peer/manager *comment threads* beyond a single review
comment, notifications/reminders for the cadence.

## Conventions (inherited from the existing `items` slice)

- **IDs:** `text` primary keys defaulting to `crypto.randomUUID()`.
- **Timestamps:** plain epoch-ms `integer` columns (`number` end-to-end, no
  Drizzle date mode).
- **Identity:** every request carries a Cloudflare Access identity
  (`{ email, sub }`); the dev bypass is unchanged. **`email` is the canonical
  key** everything links by.
- **Validation:** Zod schemas live in `@moonmarks/shared`; routes validate with
  `@hono/zod-validator`, throwing `ApiError(400, 'validation_error', …)` on
  failure. Errors flow through the existing `onError` handler.
- **Routing:** all endpoints chain onto one expression so `AppType` accumulates
  every route's types (the `hc` client depends on this).
- The throwaway **`items`** slice stays untouched this cycle (the web app still
  imports it); it is removed when the web UI is rebuilt on marks. New tables are
  added alongside it.

## The rating model (fixed, not configurable)

Every mark is rated on four fixed dimensions, baked into the schema and Zod:

| Dimension | Type | Values |
|---|---|---|
| `impact` | integer | 1–4 |
| `complexity` | integer | 1–4 |
| `ownership` | enum | `self-initiated` \| `top-down` \| `mixed` |
| `timeliness` | integer | 1–4 |

The **same** four dimensions are used for both the owner's self-assessment and
each reviewer's assessment (the `ownership` enum and the `1–4` dimension type are
shared Zod definitions reused in both places).

## Entities

### `profiles`

One row per employee, **upserted on the first authenticated request** (see
`GET /api/me`). The display name defaults from the Access `name` claim if
present, else the email local-part, and is editable.

| Column | Type | Notes |
|---|---|---|
| `id` | text PK (uuid) | |
| `email` | text, **unique** | Access `email`; canonical identity key |
| `sub` | text | Access `sub` |
| `displayName` | text | prefilled (name claim → email local-part); editable |
| `managerEmail` | text, nullable | default manager, by email (lazy-linked) |
| `cadenceAnchor` | int (epoch-ms) | start of period 0 |
| `cadenceIntervalDays` | int, default `14` | bi-weekly |
| `createdAt` / `updatedAt` | int (epoch-ms) | |

### `marks` (self-assessment, owner-authored)

| Column | Type | Notes |
|---|---|---|
| `id` | text PK (uuid) | |
| `ownerEmail` | text | owner identity; forced to the requester on create |
| `title` | text, required | |
| `description` | text, required | the narrative — central to the evidence goal |
| `impact` | int (1–4) | self-rating |
| `complexity` | int (1–4) | self-rating |
| `ownership` | enum | self-rating |
| `timeliness` | int (1–4) | self-rating |
| `managerEmail` | text, nullable | defaulted from `profile.managerEmail`, overridable per mark |
| `periodStart` | int (epoch-ms) | auto-derived from owner cadence, overridable |
| `status` | enum `draft` \| `submitted` | editing allowed in either state this cycle |
| `createdAt` / `updatedAt` | int (epoch-ms) | |

### Child tables

All child tables **cascade-delete** with their parent mark and carry a
**denormalized `ownerEmail`** — copied from the parent mark on insert and
**immutable** thereafter (ownership never transfers), so it cannot drift. This
enables owner-scoped queries and authorization checks without joining back to
`marks`.

- **`mark_peers`** — 0..N peer assignees.
  `{ id, markId, ownerEmail, peerEmail }`; **unique (`markId`, `peerEmail`)**.
- **`mark_tags`** — queryable tags for filtering (not JSON).
  `{ id, markId, ownerEmail, tag }`; **unique (`markId`, `tag`)**.
- **`mark_evidence`** — 0..N supporting links.
  `{ id, markId, ownerEmail, url, label? }`.
- **`mark_roadblocks`** — 0..N obstacles faced.
  `{ id, markId, ownerEmail, description, url? }`.
- **`reviews`** — one reviewer's assessment of a mark.
  `{ id, markId, ownerEmail, reviewerEmail, role, impact, complexity, ownership,
  timeliness, comment?, reviewedAt, createdAt, updatedAt }`;
  **unique (`markId`, `reviewerEmail`)**.
  - `role` is `manager` \| `peer`, derived and validated from the requester's
    relationship to the mark on write (not client-supplied).
  - `ownerEmail` = whose mark it is; `reviewerEmail` = who wrote the review —
    two distinct people. Both are indexed to support "reviews of my marks" and
    "reviews I authored".
  - All four ratings are **required** to submit a review; `comment` is optional.
  - `reviewedAt` is the server time the review was submitted/last updated.

## Period derivation

A mark belongs to one bi-weekly period, identified by its `periodStart`
(epoch-ms). On create it is derived from the **owner's** cadence and today:

```
intervalMs  = profile.cadenceIntervalDays * 86_400_000
n           = floor((now - profile.cadenceAnchor) / intervalMs)
periodStart = profile.cadenceAnchor + n * intervalMs
```

The client **may override** `periodStart` on create/update to backfill a prior
period. Dates before the anchor yield a negative `n` (a period in the past),
which is valid. The derivation is a pure, unit-tested helper.

## Authorization (identity = Access `email` per request)

| Action | Who |
|---|---|
| Read/update own profile | owner (`profile.email == requester`) |
| Create a mark | anyone; `ownerEmail` is forced to the requester |
| **Read** a mark | owner **OR** `mark.managerEmail == requester` **OR** requester `== owner's profile.managerEmail` **OR** requester ∈ `mark_peers` |
| Update/delete a mark (content, self-ratings, peers, tags, evidence, roadblocks, status, period) | **owner only** |
| Upsert a review (four ratings + comment) | an **assigned manager/peer only**, writing **only their own** review row |

- Owners **cannot** write or edit reviews. Reviewers **cannot** edit mark
  content or self-ratings.
- A reviewer's `role` is derived: requester is the mark's manager (via
  `mark.managerEmail` or the owner's `profile.managerEmail`) → `manager`;
  requester ∈ `mark_peers` → `peer`; otherwise the review write is forbidden.

## API surface (Hono → typed `AppType`)

| Method & path | Purpose |
|---|---|
| `GET /api/me` | Upsert the caller's profile from Access identity; return it |
| `GET /api/profile` | Return the caller's profile |
| `PATCH /api/profile` | Update `displayName`, `managerEmail`, `cadenceAnchor`, `cadenceIntervalDays` |
| `GET /api/marks` | List **visible** marks with **sort / filter / search** (below); each row includes its `tags` and `peers` |
| `POST /api/marks` | Create a mark with nested `peers` / `tags` / `evidence` / `roadblocks` arrays |
| `GET /api/marks/:id` | Return one mark with nested children **and** its reviews (authz-gated) |
| `PATCH /api/marks/:id` | Owner update: content, self-ratings, `managerEmail`, `periodStart`, `status`, and replace the nested arrays |
| `DELETE /api/marks/:id` | Owner delete (cascades children) |
| `PUT /api/marks/:id/review` | Upsert the requester's review (manager/peer only) |

Peers, tags, evidence, and roadblocks are managed as **arrays in the mark
create/PATCH payload** (replace-on-write), keeping the surface small.

### `GET /api/marks` query parameters

- **Scope:** returns marks the caller may read (owner + manager/peer visibility).
- **Filter:** `status`, `tag`, `period` (a `periodStart`), and optionally
  `owner` (an email the caller is allowed to see, e.g. a manager viewing a
  report).
- **Search:** `q` — substring match over `title` and `description`.
- **Sort:** `sort` ∈ `createdAt` | `periodStart` | a dimension; `order` ∈
  `asc` | `desc` (default `createdAt` desc).
- **No pagination** this cycle: the route returns all visible marks matching
  the filters. Pagination can be added later if list sizes warrant it.

List rows are mark summaries that **include `tags` and `peers`** (the fields a
list UI needs for chips and peer avatars), fetched by batch-loading those two
child tables for the returned mark ids. `evidence`, `roadblocks`, and `reviews`
remain **detail-only**, returned by the `GET /api/marks/:id` route.

## Shared Zod schemas (`@moonmarks/shared`)

Reusable primitives and per-entity schemas with inferred types exported:

- `DimensionSchema = z.number().int().min(1).max(4)`
- `OwnershipSchema = z.enum(['self-initiated', 'top-down', 'mixed'])`
- `StatusSchema = z.enum(['draft', 'submitted'])`
- `RoleSchema = z.enum(['manager', 'peer'])`
- `ProfileSchema`, `UpdateProfileSchema`
- `EvidenceSchema` (`url`, `label?`), `RoadblockSchema` (`description`, `url?`),
  `PeerSchema` (`peerEmail`), tags as `z.string()[]`
- `CreateMarkSchema`, `MarkSchema` (full, with all nested arrays),
  `MarkSummarySchema` (mark fields + `tags` + `peers`, for the list route),
  `UpdateMarkSchema`
- `ReviewSchema`, `UpsertReviewSchema`
  (`impact`, `complexity`, `ownership`, `timeliness`, `comment?`)

## Testing (Vitest + D1, existing `apply-migrations` helper)

- Profile upsert is idempotent; display-name defaulting (name claim vs
  email local-part).
- Period derivation math: on/before/after anchor, interval boundaries, override.
- Mark CRUD; nested arrays replace-on-write; child `ownerEmail` denormalization
  invariant (children always carry the parent's owner).
- Authorization matrix: owner / manager / profile-manager / peer / stranger
  read; owner-only writes; reviewer-only review writes; owner cannot review;
  reviewer cannot edit mark content.
- Reviews: upsert, uniqueness per reviewer, `role` derivation, all-four-ratings
  required, optional comment.
- List: filter (status/tag/period/owner), search `q`, sort/order.

## Constraints & invariants

- Four fixed dimensions; `ownership` enum and `1–4` dimension type are single
  shared definitions reused for self and reviewer ratings.
- `email` is the canonical identity key; manager/peer references are emails,
  lazily linked to a profile if/when one exists.
- Child `ownerEmail` is set on insert from the parent mark and never mutated.
- One chained Hono expression backs `AppType`; the `hc` client relies on it.
- uuid text PKs; epoch-ms integer timestamps throughout.
- No web/UI, visualization, AI, or MCP code in this cycle.
