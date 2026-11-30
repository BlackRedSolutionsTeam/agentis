import { parseAgentFile } from '@agentis/core/agent-file'
import type { StorageAdapter } from '@/shared/platform/storage/StorageAdapter'

export interface LegacyWorkflow {
  key: string
  name: string
  text: string
}

export async function listLegacyWorkflows(storage: StorageAdapter): Promise<LegacyWorkflow[]> {
  if ((await storage.read('legacy')) !== null) return []
  const keys = await storage.list('workspaces/')
  const found: LegacyWorkflow[] = []
  for (const key of keys) {
    const text = await storage.read(key)
    if (text === null) continue
    const parsed = parseAgentFile(text)
    if (parsed.ok) found.push({ key, name: parsed.workspace.name, text })
  }
  return found
}

export async function markLegacyHandled(
  storage: StorageAdapter,
  outcome: 'imported' | 'dismissed',
  now: string = new Date().toISOString(),
): Promise<void> {
  await storage.write('legacy', `${JSON.stringify({ outcome, at: now })}\n`)
}

export interface LegacyImportReport {
  imported: number
  failed: number
}

export async function importLegacyWorkflows(
  entries: readonly LegacyWorkflow[],
  send: (text: string) => Promise<unknown>,
): Promise<LegacyImportReport> {
  let imported = 0
  let failed = 0
  for (const entry of entries) {
    try {
      await send(entry.text)
      imported += 1
    } catch {
      failed += 1
    }
  }
  return { imported, failed }
}
