import type { StorageAdapter } from '@/shared/platform/storage/StorageAdapter'
import { DEFAULT_SETTINGS, settingsRecord, type Settings } from './repositoryRecords'

export interface SettingsRepository {
  getSettings: () => Promise<Settings>
  updateSettings: (patch: Partial<Settings>) => Promise<Settings>
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

export function createSettingsRepository(storage: StorageAdapter): SettingsRepository {
  let queueTail: Promise<unknown> = Promise.resolve()

  function serial<T>(task: () => Promise<T>): Promise<T> {
    const run = queueTail.then(task)
    queueTail = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  async function getSettings(): Promise<Settings> {
    const text = await storage.read('settings')
    if (text === null) return DEFAULT_SETTINGS
    const parsed = settingsRecord.safeParse(parseJson(text))
    if (!parsed.success) return DEFAULT_SETTINGS
    const { effects, exportTargets } = parsed.data
    return { effects, exportTargets }
  }

  async function writeSettings(settings: Settings): Promise<void> {
    const record = { format: 'agentis.settings', version: 1, ...settings }
    await storage.write('settings', `${JSON.stringify(record, null, 2)}\n`)
  }

  return {
    getSettings,
    updateSettings: (patch) =>
      serial(async () => {
        const current = await getSettings()
        const next = { ...current, ...patch }
        if (JSON.stringify(next) !== JSON.stringify(current)) await writeSettings(next)
        return next
      }),
  }
}
