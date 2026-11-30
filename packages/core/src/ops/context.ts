import { newId } from '../ids'
import type { Id, Workspace } from '../types'

export interface OpContext {
  now: () => string
  newId: () => Id
}

export const systemContext: OpContext = {
  now: () => new Date().toISOString(),
  newId,
}

export interface Added<T> {
  workspace: Workspace
  item: T
}
