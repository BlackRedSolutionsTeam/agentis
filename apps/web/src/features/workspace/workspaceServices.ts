import { createBrowserFiles } from '@/shared/platform/files/browserFiles'
import type { FileGateway } from '@/shared/platform/files/FileGateway'
import { createBrowserStorage } from '@/shared/platform/storage/browserStorage'
import type { StorageAdapter } from '@/shared/platform/storage/StorageAdapter'
import { createSettingsRepository, type SettingsRepository } from './settingsRepository'

let storage: StorageAdapter | null = null
let settings: SettingsRepository | null = null
let files: FileGateway | null = null

export function getBrowserStorage(): StorageAdapter {
  storage ??= createBrowserStorage()
  return storage
}

export function getSettingsRepository(): Promise<SettingsRepository> {
  settings ??= createSettingsRepository(getBrowserStorage())
  return Promise.resolve(settings)
}

export function getFileGateway(): FileGateway {
  files ??= createBrowserFiles()
  return files
}
