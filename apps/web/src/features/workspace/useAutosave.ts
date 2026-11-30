import { useCallback, useEffect, useRef, useState } from 'react'
import { createAutosave, hasUnsavedWork, type Autosave, type AutosaveSnapshot } from './autosave'
import { bindStoreToAutosave } from './storeBinding'
import { isConflictError, isPermanentSaveError, type WorkflowSync } from './workflowSync'

const IDLE: AutosaveSnapshot = { status: 'idle', error: null, savedAt: null }

export interface UseAutosaveResult {
  snapshot: AutosaveSnapshot
  flush: () => Promise<void>
  cancel: () => void
  resume: () => void
  status: () => AutosaveSnapshot['status']
}

export function useAutosave(sync: WorkflowSync | null, onClosed?: () => void): UseAutosaveResult {
  const autosaveRef = useRef<Autosave | null>(null)
  const [snapshot, setSnapshot] = useState<AutosaveSnapshot>(IDLE)
  const onClosedRef = useRef(onClosed)
  useEffect(() => {
    onClosedRef.current = onClosed
  })

  useEffect(() => {
    if (sync === null) return undefined
    const autosave = createAutosave({
      save: (workspace) => sync.save(workspace),
      isConflict: isConflictError,
      isPermanent: isPermanentSaveError,
    })
    autosaveRef.current = autosave
    const unsubscribeStatus = autosave.subscribe(setSnapshot)

    const unsubscribeStore = bindStoreToAutosave(sync.workflowId, autosave.schedule)

    const flushWithKeepalive = (): void => {
      const pending = autosave.peekPending()
      if (pending === null) return
      void sync.save(pending, true).catch(() => undefined)
    }
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') void autosave.flush()
    }
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      if (hasUnsavedWork(autosave)) event.preventDefault()
    }
    window.addEventListener('pagehide', flushWithKeepalive)
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      unsubscribeStore()
      unsubscribeStatus()
      window.removeEventListener('pagehide', flushWithKeepalive)
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('visibilitychange', onVisibility)
      void autosave.flush().finally(() => {
        autosave.dispose()
        onClosedRef.current?.()
      })
      autosaveRef.current = null
    }
  }, [sync])

  const flush = useCallback(() => autosaveRef.current?.flush() ?? Promise.resolve(), [])
  const cancel = useCallback(() => {
    autosaveRef.current?.cancel()
  }, [])
  const resume = useCallback(() => {
    autosaveRef.current?.resume()
  }, [])
  const status = useCallback(() => autosaveRef.current?.getSnapshot().status ?? 'idle', [])

  return { snapshot, flush, cancel, resume, status }
}
