import type { Workspace } from '@agentis/core'

export type ImportMode = 'new' | 'replace'

export interface PendingImport {
  text: string
  byteLength: number
  workspace: Workspace
  migratedFrom: number | null
}
