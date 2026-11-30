import {
  isWorkspaceKey,
  StorageError,
  type StorageAdapter,
  type StorageKey,
} from './StorageAdapter'

const PREFIX = 'agentis:v1:'

function isQuotaError(cause: unknown): boolean {
  return (
    cause instanceof DOMException &&
    (cause.name === 'QuotaExceededError' || cause.name === 'NS_ERROR_DOM_QUOTA_REACHED')
  )
}

export function createBrowserStorage(store: Storage = window.localStorage): StorageAdapter {
  return {
    kind: 'browser',
    init: () => Promise.resolve(),
    read: (key) => {
      try {
        return Promise.resolve(store.getItem(PREFIX + key))
      } catch (cause) {
        return Promise.reject(
          new StorageError('storage-falhou', 'Não foi possível ler os dados.', { cause }),
        )
      }
    },
    write: (key, text) => {
      try {
        store.setItem(PREFIX + key, text)
        return Promise.resolve()
      } catch (cause) {
        const error = isQuotaError(cause)
          ? new StorageError(
              'storage-cheio',
              'O armazenamento do navegador está cheio. Exporte um .agent e apague workspaces.',
              { cause },
            )
          : new StorageError('storage-falhou', 'Não foi possível gravar os dados.', { cause })
        return Promise.reject(error)
      }
    },
    remove: (key) => {
      try {
        store.removeItem(PREFIX + key)
        return Promise.resolve()
      } catch (cause) {
        return Promise.reject(
          new StorageError('storage-falhou', 'Não foi possível apagar os dados.', { cause }),
        )
      }
    },
    list: (prefix) => {
      try {
        const keys: StorageKey[] = []
        for (let index = 0; index < store.length; index += 1) {
          const raw = store.key(index)
          if (raw === null || !raw.startsWith(PREFIX)) continue
          const key = raw.slice(PREFIX.length)
          if (key.startsWith(prefix) && isWorkspaceKey(key)) keys.push(key)
        }
        return Promise.resolve(keys)
      } catch (cause) {
        return Promise.reject(
          new StorageError('storage-falhou', 'Não foi possível listar os dados.', { cause }),
        )
      }
    },
  }
}
