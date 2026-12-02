import { createBrowserStorage } from '@/shared/platform/storage/browserStorage'
import type { StorageAdapter } from '@/shared/platform/storage/StorageAdapter'
import { createSettingsRepository, type SettingsRepository } from './settingsRepository'

let storage: StorageAdapter | null = null
let settings: SettingsRepository | null = null

export function getBrowserStorage(): StorageAdapter {
  storage ??= createBrowserStorage()
  return storage
}

export function getSettingsRepository(): Promise<SettingsRepository> {
  settings ??= createSettingsRepository(getBrowserStorage())
  return Promise.resolve(settings)
}
