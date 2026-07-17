// A mark belongs to one bi-weekly period identified by its start (epoch-ms),
// computed from the owner's cadence anchor + interval. Pure and deterministic.
export function derivePeriodStart(anchor: number, intervalDays: number, now: number): number {
  const intervalMs = intervalDays * 86_400_000;
  const n = Math.floor((now - anchor) / intervalMs);
  return anchor + n * intervalMs;
}
