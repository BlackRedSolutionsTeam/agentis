export interface SavedViewport {
  x: number
  y: number
  zoom: number
}

const PREFIX = 'agentis:view:'

function isViewport(value: unknown): value is SavedViewport {
  if (typeof value !== 'object' || value === null) return false
  const { x, y, zoom } = value as Record<string, unknown>
  return (
    typeof x === 'number' &&
    typeof y === 'number' &&
    typeof zoom === 'number' &&
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    Number.isFinite(zoom) &&
    zoom > 0
  )
}

export function readSavedViewport(
  workflowId: string,
  store: Pick<Storage, 'getItem'> | null = browserStore(),
): SavedViewport | null {
  if (store === null) return null
  try {
    const raw = store.getItem(PREFIX + workflowId)
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    return isViewport(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function writeSavedViewport(
  workflowId: string,
  viewport: SavedViewport,
  store: Pick<Storage, 'setItem'> | null = browserStore(),
): void {
  if (store === null) return
  try {
    store.setItem(PREFIX + workflowId, JSON.stringify(viewport))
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
