import type { ConfirmResult } from '@/shared/ui/confirmStore'
import type { SaveStatus } from '@/features/workspace'

export type LeaveDecision = 'leave' | 'stay'

export interface LeaveDeps {
  status: () => SaveStatus
  flush: () => Promise<void>
  ask: () => Promise<ConfirmResult>
  download: () => Promise<boolean>
}

export function isClean(status: SaveStatus): boolean {
  return status === 'idle' || status === 'saved'
}

export async function resolveLeave(deps: LeaveDeps): Promise<LeaveDecision> {
  if (isClean(deps.status())) return 'leave'
  await deps.flush()
  if (isClean(deps.status())) return 'leave'
  const answer = await deps.ask()
  if (answer === 'cancel') return 'stay'
  if (answer === 'extra' && !(await deps.download())) return 'stay'
  return 'leave'
}
