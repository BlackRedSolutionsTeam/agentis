export function remainingSeconds(until: number | null, now: number): number {
  if (until === null) return 0
  return Math.max(0, Math.ceil((until - now) / 1000))
}
