export type StorageKey = 'index' | 'settings' | 'legacy' | `workspaces/${string}`

export type StorageErrorCode = 'storage-cheio' | 'storage-falhou'

export class StorageError extends Error {
  readonly code: StorageErrorCode

  constructor(code: StorageErrorCode, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'StorageError'
    this.code = code
  }
}

export interface StorageAdapter {
  readonly kind: 'browser' | 'memory'
  init(): Promise<void>
  read(key: StorageKey): Promise<string | null>
  write(key: StorageKey, text: string): Promise<void>
  remove(key: StorageKey): Promise<void>
  list(prefix: 'workspaces/'): Promise<StorageKey[]>
}

export function isWorkspaceKey(key: string): key is `workspaces/${string}` {
  return key.startsWith('workspaces/')
}
