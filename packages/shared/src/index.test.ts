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

  it('rejects a title longer than 120 chars', () => {
    const r = CreateItemSchema.safeParse({ title: 'x'.repeat(121), category: 'space', value: 5 });
    expect(r.success).toBe(false);
  });

  it('rejects a category longer than 60 chars', () => {
    const r = CreateItemSchema.safeParse({ title: 'Moon', category: 'x'.repeat(61), value: 5 });
    expect(r.success).toBe(false);
  });

  it('rejects an empty category', () => {
    const r = CreateItemSchema.safeParse({ title: 'Moon', category: '', value: 5 });
    expect(r.success).toBe(false);
  });

  it('accepts a value of 0', () => {
    const r = CreateItemSchema.safeParse({ title: 'Moon', category: 'space', value: 0 });
    expect(r.success).toBe(true);
  });
});

describe('ItemSchema', () => {
  it('accepts a full item row', () => {
    const row = { id: 'abc', title: 'Moon', category: 'space', value: 5, createdAt: 1700000000000 };
    expect(ItemSchema.parse(row)).toEqual(row);
  });
});
