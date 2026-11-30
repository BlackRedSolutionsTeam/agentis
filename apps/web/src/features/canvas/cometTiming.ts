const HASH_BUCKETS = 1000

export function edgePhase(id: string): number {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) % 1_000_003
  return (hash % HASH_BUCKETS) / HASH_BUCKETS
}

export function cometBegin(id: string, index: number, count: number, cycle: number): number {
  return -((index / count + edgePhase(id)) * cycle)
}

export function dashDelay(id: string, durationSeconds: number): number {
  return -edgePhase(id) * durationSeconds
}
