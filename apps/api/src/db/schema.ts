import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const items = sqliteTable('items', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  title: text('title').notNull(),
  category: text('category').notNull(),
  value: integer('value').notNull(),
  // Plain epoch-ms integer (no Drizzle date mode) so it is a `number` end-to-end.
  createdAt: integer('created_at')
    .notNull()
    .$defaultFn(() => Date.now()),
});

export type ItemRow = typeof items.$inferSelect;
export type NewItemRow = typeof items.$inferInsert;

const uuid = () => crypto.randomUUID();

export const profiles = sqliteTable('profiles', {
  id: text('id').primaryKey().$defaultFn(uuid),
  email: text('email').notNull().unique(),
  sub: text('sub').notNull(),
  displayName: text('display_name').notNull(),
  managerEmail: text('manager_email'),
  cadenceAnchor: integer('cadence_anchor').notNull(),
  cadenceIntervalDays: integer('cadence_interval_days').notNull().default(14),
  createdAt: integer('created_at')
    .notNull()
    .$defaultFn(() => Date.now()),
  updatedAt: integer('updated_at')
    .notNull()
    .$defaultFn(() => Date.now()),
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
    createdAt: integer('created_at')
      .notNull()
      .$defaultFn(() => Date.now()),
    updatedAt: integer('updated_at')
      .notNull()
      .$defaultFn(() => Date.now()),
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
    markId: text('mark_id')
      .notNull()
      .references(() => marks.id),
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
    markId: text('mark_id')
      .notNull()
      .references(() => marks.id),
    ownerEmail: text('owner_email').notNull(),
    tag: text('tag').notNull(),
  },
  (t) => [uniqueIndex('mark_tags_unq').on(t.markId, t.tag), index('mark_tags_tag_idx').on(t.tag)],
);

export const markEvidence = sqliteTable(
  'mark_evidence',
  {
    id: text('id').primaryKey().$defaultFn(uuid),
    markId: text('mark_id')
      .notNull()
      .references(() => marks.id),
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
    markId: text('mark_id')
      .notNull()
      .references(() => marks.id),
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
    markId: text('mark_id')
      .notNull()
      .references(() => marks.id),
    ownerEmail: text('owner_email').notNull(),
    reviewerEmail: text('reviewer_email').notNull(),
    role: text('role').notNull(),
    impact: integer('impact').notNull(),
    complexity: integer('complexity').notNull(),
    ownership: text('ownership').notNull(),
    timeliness: integer('timeliness').notNull(),
    comment: text('comment'),
    reviewedAt: integer('reviewed_at').notNull(),
    createdAt: integer('created_at')
      .notNull()
      .$defaultFn(() => Date.now()),
    updatedAt: integer('updated_at')
      .notNull()
      .$defaultFn(() => Date.now()),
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
