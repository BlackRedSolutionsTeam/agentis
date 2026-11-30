export function loadEditorModule() {
  return import('@/features/editor')
}

export function preloadEditor(): void {
  loadEditorModule().catch(() => undefined)
}

export function preloadEditorWhenIdle(): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const handle = window.requestIdleCallback(preloadEditor, { timeout: 3000 })
    return () => {
      window.cancelIdleCallback(handle)
    }
  }
  const timer = setTimeout(preloadEditor, 1500)
  return () => {
    clearTimeout(timer)
  }
}
