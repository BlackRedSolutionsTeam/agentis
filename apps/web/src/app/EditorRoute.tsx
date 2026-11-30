import { lazy, Suspense } from 'react'
import { useDelayedFlag } from '@/shared/ui/useDelayedFlag'
import { BootScreen } from '@/shared/ui/BootScreen'
import { loadEditorModule } from './preloadEditor'

const EditorPage = lazy(() => loadEditorModule().then((module) => ({ default: module.EditorPage })))

function EditorFallback() {
  const visible = useDelayedFlag(true)
  return visible ? <BootScreen message="Abrindo o editor…" /> : null
}

export function EditorRoute() {
  return (
    <Suspense fallback={<EditorFallback />}>
      <EditorPage />
    </Suspense>
  )
}
