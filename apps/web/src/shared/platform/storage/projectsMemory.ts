const SIDEBAR_KEY = 'agentis:projects:sidebar-collapsed'
const SECTIONS_KEY = 'agentis:projects:collapsed-sections'
const SECTIONS_MAX = 1001

type Reader = Pick<Storage, 'getItem'> | null
type Writer = Pick<Storage, 'setItem'> | null

function browserStore(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function readProjectSidebarCollapsed(store: Reader = browserStore()): boolean {
  if (store === null) return false
  try {
    return store.getItem(SIDEBAR_KEY) === '1'
  } catch {
    return false
  }
}

export function writeProjectSidebarCollapsed(
  collapsed: boolean,
  store: Writer = browserStore(),
): void {
  if (store === null) return
  try {
    store.setItem(SIDEBAR_KEY, collapsed ? '1' : '0')
  } catch {
    return
  }
}

export function readCollapsedSections(store: Reader = browserStore()): string[] {
  if (store === null) return []
  try {
    const raw = store.getItem(SECTIONS_KEY)
    if (raw === null) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string').slice(0, SECTIONS_MAX)
  } catch {
    return []
  }
}

export function writeCollapsedSections(
  ids: readonly string[],
  store: Writer = browserStore(),
): void {
  if (store === null) return
  try {
    store.setItem(SECTIONS_KEY, JSON.stringify(ids.slice(0, SECTIONS_MAX)))
  } catch {
    return
  }
}
