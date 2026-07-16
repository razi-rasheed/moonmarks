import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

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
