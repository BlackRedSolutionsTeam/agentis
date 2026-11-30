import type { OpContext } from './context'

export function createTestContext(startAt = Date.UTC(2026, 10, 30, 12, 0, 0)): OpContext & {
  tick: (ms: number) => void
} {
  let counter = 0
  let clock = startAt
  return {
    now: () => new Date(clock).toISOString(),
    newId: () => {
      counter += 1
      return `id-${counter}`
    },
    tick: (ms) => {
      clock += ms
    },
  }
}
