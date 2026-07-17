import type { Review, UpsertReview } from '@moonmarks/shared';
import { and, eq } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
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
  if (!r) throw new Error('upsertReview: row missing after insert/update');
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
