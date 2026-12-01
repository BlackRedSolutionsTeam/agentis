const KEY = 'agentis:skill-library:collapsed'

export function readLibraryCollapsed(
  store: Pick<Storage, 'getItem'> | null = browserStore(),
): boolean | null {
  if (store === null) return null
  try {
    const raw = store.getItem(KEY)
    return raw === null ? null : raw === '1'
  } catch {
    return null
  }
}

export function writeLibraryCollapsed(
  collapsed: boolean,
  store: Pick<Storage, 'setItem'> | null = browserStore(),
): void {
  if (store === null) return
  try {
    store.setItem(KEY, collapsed ? '1' : '0')
  } catch {
    return
  }
}

function browserStore(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}
