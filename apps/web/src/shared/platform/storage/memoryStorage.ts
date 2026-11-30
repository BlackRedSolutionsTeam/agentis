import { isWorkspaceKey, type StorageAdapter, type StorageKey } from './StorageAdapter'

export function createMemoryStorage(initial: Record<string, string> = {}): StorageAdapter {
  const data = new Map<string, string>(Object.entries(initial))
  return {
    kind: 'memory',
    init: () => Promise.resolve(),
    read: (key) => Promise.resolve(data.get(key) ?? null),
    write: (key, text) => {
      data.set(key, text)
      return Promise.resolve()
    },
    remove: (key) => {
      data.delete(key)
      return Promise.resolve()
    },
    list: (prefix) => {
      const keys = [...data.keys()].filter((key) => key.startsWith(prefix)).filter(isWorkspaceKey)
      return Promise.resolve(keys satisfies StorageKey[])
    },
  }
}
