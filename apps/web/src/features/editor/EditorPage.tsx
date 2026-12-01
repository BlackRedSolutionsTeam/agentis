import { ReactFlowProvider } from '@xyflow/react'
import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { CanvasView, useCanvasCommands } from '@/features/canvas'
import { DropOverlay, ImportDialog } from '@/features/import'
import { ProjectDialogs } from '@/features/projects'
import { SkillLibrary } from '@/features/skills'
import { useWorkspaceStore } from '@/features/workspace'
import type { WorkflowSummary } from '@/shared/api/contract'
import { queryKeys } from '@/shared/api/queryKeys'
import { DURATION, EASE, SPRING, useEffectsLevel, variants } from '@/shared/motion'
import { BootScreen } from '@/shared/ui/BootScreen'
import { GraphThumb } from '@/shared/ui/GraphThumb'
import { Spinner } from '@/shared/ui/Spinner'
import { useAppStore } from './appStore'
import { ConflictBar } from './ConflictBar'
import { InspectorHost } from './InspectorHost'
import { ShortcutsSheet } from './ShortcutsSheet'
import { TopBar } from './TopBar'
import { useEditorImport } from './useEditorImport'
import { useEditorSession } from './useEditorSession'
import { useHotkeys } from './useHotkeys'
import { useLeaveGuard } from './useLeaveGuard'

const ExportDialog = lazy(() =>
  import('@/features/export').then((module) => ({ default: module.ExportDialog })),
)

export function EditorPage() {
  const { id } = useParams()
  if (id === undefined) return <Navigate to="/app" replace />
  return (
    <ReactFlowProvider>
      <EditorShell key={id} workflowId={id} />
    </ReactFlowProvider>
  )
}

function useCachedThumbnail(workflowId: string): WorkflowSummary['thumbnail'] {
  const client = useQueryClient()
  const lists = client.getQueriesData<WorkflowSummary[]>({ queryKey: queryKeys.workflows })
  for (const [, data] of lists) {
    if (!Array.isArray(data)) continue
    const found = data.find((item) => item.id === workflowId)
    if (found !== undefined) return found.thumbnail
  }
  return null
}

function useDelayedLoading(loading: boolean): boolean {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!loading) return undefined
    const timer = setTimeout(() => {
      setSlow(true)
    }, 150)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [loading])
  return loading && slow
}

function EditorShell({ workflowId }: { workflowId: string }) {
  const navigate = useNavigate()
  const reduced = useEffectsLevel() === 'reduced'
  const session = useEditorSession(workflowId)
  useLeaveGuard(session.phase === 'ready', session)
  const thumbnail = useCachedThumbnail(workflowId)
  const slowLoading = useDelayedLoading(session.phase === 'loading')
  const fromDashboard = thumbnail !== null && !reduced
  const [focusToken, setFocusToken] = useState(0)
  const back = useCallback(() => {
    void navigate('/app')
  }, [navigate])

  if (session.phase === 'error' || session.phase === 'missing') {
    return (
      <BootScreen
        error={
          session.phase === 'missing'
            ? 'Esse workflow não existe ou foi excluído.'
            : (session.error ?? '')
        }
        title={
          session.phase === 'missing'
            ? 'Workflow não encontrado'
            : 'Não foi possível abrir o workflow'
        }
        {...(session.phase === 'error' ? { onRetry: session.retry } : {})}
        onBack={back}
      />
    )
  }

  return (
    <motion.div
      variants={reduced ? variants.reducedFade : variants.pageEnter}
      initial={fromDashboard ? false : 'hidden'}
      animate="visible"
      exit="exit"
      className="bg-canvas text-text relative h-full overflow-clip"
    >
      <motion.div
        layoutId={reduced ? undefined : `wf-${workflowId}`}
        transition={SPRING.morph}
        className="bg-canvas absolute inset-0"
        style={{ borderRadius: 0 }}
      >
        <div className="surface-backdrop" aria-hidden="true" />
        <motion.div
          initial={false}
          animate={{
            opacity: session.phase === 'ready' ? 0 : 1,
            transition: { duration: 0.15, ease: EASE.standard },
          }}
          className="pointer-events-none absolute inset-0 p-[10%]"
          aria-hidden="true"
        >
          {thumbnail !== null && <GraphThumb thumbnail={thumbnail} className="size-full" />}
        </motion.div>
      </motion.div>
      {session.phase === 'ready' ? (
        <ReadyEditor
          routeWorkflowId={workflowId}
          session={session}
          onBack={back}
          focusToken={focusToken}
          onResolveRequest={() => {
            setFocusToken((value) => value + 1)
          }}
        />
      ) : (
        <>
          <header className="absolute inset-x-0 top-0 z-30 flex h-12 items-center px-4">
            <AnimatePresence>
              {slowLoading && (
                <motion.span
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1, transition: { duration: DURATION.base } }}
                  exit={{ opacity: 0 }}
                  className="text-text-2 flex items-center gap-2 text-xs"
                  role="status"
                >
                  <Spinner size={12} />
                  Carregando…
                </motion.span>
              )}
            </AnimatePresence>
          </header>
        </>
      )}
    </motion.div>
  )
}

interface ReadyProps {
  routeWorkflowId: string
  session: ReturnType<typeof useEditorSession>
  onBack: () => void
  focusToken: number
  onResolveRequest: () => void
}

function ReadyEditor({
  routeWorkflowId,
  session,
  onBack,
  focusToken,
  onResolveRequest,
}: ReadyProps) {
  const commands = useCanvasCommands()
  const workflowId = useWorkspaceStore((state) => state.workspace?.id ?? null)
  const nodeIds = useWorkspaceStore((state) => state.selection.nodeIds)
  const workspaceName = useWorkspaceStore((state) => state.workspace?.name ?? '')
  const exportOpen = useAppStore((state) => state.exportDialogOpen)
  const [exportMounted, setExportMounted] = useState(false)
  if (exportOpen && !exportMounted) setExportMounted(true)
  const exportMode = useAppStore((state) => state.exportMode)
  const closeExport = useAppStore((state) => state.closeExportDialog)
  const shortcutsOpen = useAppStore((state) => state.shortcutsOpen)
  const setShortcutsOpen = useAppStore((state) => state.setShortcutsOpen)
  const editorImport = useEditorImport(session.bumpEpoch)

  useHotkeys({
    commands,
    flush: session.flush,
    importFile: editorImport.importFromDialog,
    back: onBack,
  })

  useEffect(() => {
    useAppStore.getState().restoreInspector()
  }, [nodeIds])

  function focusNode(id: string): void {
    useWorkspaceStore.getState().select({ nodeIds: [id], linkIds: [] })
    commands.centerOn(id)
  }

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: 0.15, delay: 0.1, ease: EASE.standard } }}
        className="absolute inset-0"
      >
        {workflowId !== null && (
          <CanvasView
            key={`${workflowId}:${session.epoch}`}
            onImport={() => {
              void editorImport.importFromDialog()
            }}
          />
        )}
      </motion.div>
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0, transition: { duration: DURATION.base, ease: EASE.standard } }}
      >
        <TopBar
          workflowId={routeWorkflowId}
          snapshot={session.saveSnapshot}
          aiPresence={session.aiPresence}
          aiChanges={session.aiChanges}
          onBack={onBack}
          onImport={() => {
            void editorImport.importFromDialog()
          }}
          onRetrySave={() => {
            void session.flush()
          }}
          onResolveConflict={onResolveRequest}
          onFocusNode={focusNode}
        />
      </motion.div>
      <AnimatePresence>
        {session.conflict !== null && (
          <ConflictBar
            key="conflict"
            conflict={session.conflict}
            onResolve={session.resolveConflict}
            onPreview={session.previewConflict}
            focusToken={focusToken}
          />
        )}
      </AnimatePresence>
      <SkillLibrary />
      <InspectorHost onFocusNode={focusNode} />
      {exportMounted && (
        <Suspense fallback={null}>
          <ExportDialog
            open={exportOpen}
            initialMode={exportMode}
            onClose={closeExport}
            onFocusNode={focusNode}
          />
        </Suspense>
      )}
      <ImportDialog
        pending={editorImport.pendingImport}
        currentName={workspaceName}
        modes={['replace']}
        onConfirm={editorImport.confirmImport}
        onCancel={editorImport.dismissImport}
      />
      <ShortcutsSheet
        open={shortcutsOpen}
        onClose={() => {
          setShortcutsOpen(false)
        }}
      />
      <DropOverlay
        onAgentFile={(text, byteLength) => {
          void editorImport.importFromText(text, byteLength)
        }}
      />
      <ProjectDialogs />
    </>
  )
}
