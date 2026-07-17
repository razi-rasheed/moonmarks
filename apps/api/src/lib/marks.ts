import type { CreateMark, Mark, MarkSummary, Review, UpdateMark } from '@moonmarks/shared';
import { and, asc, desc, eq, inArray, like, or, type SQL, sql } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import {
  type MarkRow,
  markEvidence,
  markPeers,
  markRoadblocks,
  marks,
  markTags,
  reviews,
} from '../db/schema';
import { visibleMarksWhere } from './authz';
import { derivePeriodStart } from './period';
import { getProfileByEmail } from './profile';

type DB = DrizzleD1Database;

// SQLite LIKE is case-insensitive for ASCII by default, but lowering both
// sides is explicit and safe.
const sqlLower = (col: AnySQLiteColumn) => sql`lower(${col})`;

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

// Cast justified: `stmts` is always built with at least one element (the
// parent/scalar statement) before this call, so the non-empty-tuple shape
// D1's batch() requires at compile time is always satisfied at runtime.
function asBatch(stmts: BatchItem<'sqlite'>[]): [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]] {
  if (stmts.length === 0) throw new Error('batch() requires at least one statement');
  return stmts as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]];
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

  const id = crypto.randomUUID();
  const stmts: BatchItem<'sqlite'>[] = [
    db.insert(marks).values({
      id,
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
    }),
  ];

  if (input.tags.length)
    stmts.push(
      db.insert(markTags).values(input.tags.map((tag) => ({ markId: id, ownerEmail, tag }))),
    );
  if (input.peers.length)
    stmts.push(
      db
        .insert(markPeers)
        .values(input.peers.map((p) => ({ markId: id, ownerEmail, peerEmail: p.peerEmail }))),
    );
  if (input.evidence.length)
    stmts.push(
      db.insert(markEvidence).values(
        input.evidence.map((e) => ({
          markId: id,
          ownerEmail,
          url: e.url,
          label: e.label ?? null,
        })),
      ),
    );
  if (input.roadblocks.length)
    stmts.push(
      db.insert(markRoadblocks).values(
        input.roadblocks.map((r) => ({
          markId: id,
          ownerEmail,
          description: r.description,
          url: r.url ?? null,
        })),
      ),
    );

  await db.batch(asBatch(stmts));

  const row = await getMarkRow(db, id);
  if (!row) throw new Error('mark insert failed');
  return assembleDetail(db, row);
}

export async function getMarkRow(db: DB, id: string): Promise<MarkRow | undefined> {
  const [row] = await db.select().from(marks).where(eq(marks.id, id)).limit(1);
  return row;
}

export async function getMarkDetail(db: DB, row: MarkRow): Promise<Mark & { reviews: Review[] }> {
  return assembleDetail(db, row);
}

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

  const owner = row.ownerEmail;
  const stmts: BatchItem<'sqlite'>[] = [db.update(marks).set(scalars).where(eq(marks.id, row.id))];

  if (patch.tags !== undefined) {
    stmts.push(db.delete(markTags).where(eq(markTags.markId, row.id)));
    if (patch.tags.length)
      stmts.push(
        db
          .insert(markTags)
          .values(patch.tags.map((tag) => ({ markId: row.id, ownerEmail: owner, tag }))),
      );
  }
  if (patch.peers !== undefined) {
    stmts.push(db.delete(markPeers).where(eq(markPeers.markId, row.id)));
    if (patch.peers.length)
      stmts.push(
        db
          .insert(markPeers)
          .values(
            patch.peers.map((p) => ({ markId: row.id, ownerEmail: owner, peerEmail: p.peerEmail })),
          ),
      );
  }
  if (patch.evidence !== undefined) {
    stmts.push(db.delete(markEvidence).where(eq(markEvidence.markId, row.id)));
    if (patch.evidence.length)
      stmts.push(
        db.insert(markEvidence).values(
          patch.evidence.map((e) => ({
            markId: row.id,
            ownerEmail: owner,
            url: e.url,
            label: e.label ?? null,
          })),
        ),
      );
  }
  if (patch.roadblocks !== undefined) {
    stmts.push(db.delete(markRoadblocks).where(eq(markRoadblocks.markId, row.id)));
    if (patch.roadblocks.length)
      stmts.push(
        db.insert(markRoadblocks).values(
          patch.roadblocks.map((r) => ({
            markId: row.id,
            ownerEmail: owner,
            description: r.description,
            url: r.url ?? null,
          })),
        ),
      );
  }

  await db.batch(asBatch(stmts));

  const fresh = await getMarkRow(db, row.id);
  return assembleDetail(db, fresh ?? row);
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

export interface ListOpts {
  status?: string;
  tag?: string;
  period?: number;
  owner?: string;
  q?: string;
  sort?: string;
  order?: 'asc' | 'desc';
}

// A Map (rather than a plain object) has no prototype chain to accidentally
// resolve through, so a crafted `?sort=constructor`/`__proto__`/`toString`
// simply misses and falls back to createdAt below.
const SORTABLE = new Map<string, SQL | AnySQLiteColumn>([
  ['createdAt', marks.createdAt],
  ['periodStart', marks.periodStart],
  ['impact', marks.impact],
  ['complexity', marks.complexity],
  ['timeliness', marks.timeliness],
]);

// Visible marks for the requester, narrowed by filters/search, sorted, with
// tags + peers batch-loaded (not per-row) onto each summary row. No pagination.
export async function listMarks(
  db: DB,
  requesterEmail: string,
  opts: ListOpts,
): Promise<MarkSummary[]> {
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
    const tagged = db
      .select({ id: markTags.markId })
      .from(markTags)
      .where(eq(markTags.tag, opts.tag));
    conditions.push(inArray(marks.id, tagged));
  }

  const sortCol =
    (opts.sort !== undefined ? SORTABLE.get(opts.sort) : undefined) ?? marks.createdAt;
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
  const tagsByMark = groupBy(
    tagRows,
    (t) => t.markId,
    (t) => t.tag,
  );
  const peersByMark = groupBy(
    peerRows,
    (p) => p.markId,
    (p) => p.peerEmail,
  );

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
    const bucket = m.get(k);
    if (bucket) bucket.push(val(r));
    else m.set(k, [val(r)]);
  }
  return m;
}
