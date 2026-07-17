import type { CreateMark, Mark, Review } from '@moonmarks/shared';
import { eq } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import {
  type MarkRow,
  markEvidence,
  markPeers,
  markRoadblocks,
  marks,
  markTags,
  reviews,
} from '../db/schema';
import { derivePeriodStart } from './period';
import { getProfileByEmail } from './profile';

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
// D1 batch typing is strict (non-empty tuple), so child inserts are awaited
// sequentially rather than batched — see the implementer note in the brief.
async function insertChildren(
  db: DB,
  markId: string,
  ownerEmail: string,
  input: CreateMark,
): Promise<void> {
  if (input.tags.length)
    await db.insert(markTags).values(input.tags.map((tag) => ({ markId, ownerEmail, tag })));
  if (input.peers.length)
    await db
      .insert(markPeers)
      .values(input.peers.map((p) => ({ markId, ownerEmail, peerEmail: p.peerEmail })));
  if (input.evidence.length)
    await db
      .insert(markEvidence)
      .values(
        input.evidence.map((e) => ({ markId, ownerEmail, url: e.url, label: e.label ?? null })),
      );
  if (input.roadblocks.length)
    await db.insert(markRoadblocks).values(
      input.roadblocks.map((r) => ({
        markId,
        ownerEmail,
        description: r.description,
        url: r.url ?? null,
      })),
    );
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

  if (!row) throw new Error('mark insert failed');

  await insertChildren(db, row.id, ownerEmail, input);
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
