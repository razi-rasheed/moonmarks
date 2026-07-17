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
