import { describe, expect, it } from 'vitest';
import { CreateItemSchema, ItemSchema } from './index';

describe('CreateItemSchema', () => {
  it('accepts a valid item', () => {
    const parsed = CreateItemSchema.parse({ title: 'Moon', category: 'space', value: 5 });
    expect(parsed).toEqual({ title: 'Moon', category: 'space', value: 5 });
  });

  it('rejects an empty title', () => {
    const r = CreateItemSchema.safeParse({ title: '', category: 'space', value: 5 });
    expect(r.success).toBe(false);
  });

  it('rejects a negative value', () => {
    const r = CreateItemSchema.safeParse({ title: 'Moon', category: 'space', value: -1 });
    expect(r.success).toBe(false);
  });

  it('rejects a non-integer value', () => {
    const r = CreateItemSchema.safeParse({ title: 'Moon', category: 'space', value: 1.5 });
    expect(r.success).toBe(false);
  });
});

describe('ItemSchema', () => {
  it('accepts a full item row', () => {
    const row = { id: 'abc', title: 'Moon', category: 'space', value: 5, createdAt: 1700000000000 };
    expect(ItemSchema.parse(row)).toEqual(row);
  });
});
