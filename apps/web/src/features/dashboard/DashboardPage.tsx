import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { FileUp, Plus, WifiOff } from 'lucide-react'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { LIMITS } from '@agentis/core'
import { parseAgentFile } from '@agentis/core/agent-file'
import { authClient } from '@/features/auth'
import { DropOverlay, ImportDialog, type PendingImport } from '@/features/import'
import {
  AGENT_FILE_FILTERS,
  documentToWorkspace,
  getBrowserStorage,
  getFileGateway,
  listLegacyWorkflows,
  useWorkspaceStore,
  type LegacyWorkflow,
} from '@/features/workspace'
import { workflowPath } from '@/app/appNav'
import { preloadEditorWhenIdle } from '@/app/preloadEditor'
import type { WorkflowSummary } from '@/shared/api/contract'
import { errorMessage } from '@/shared/api/http'
import { queryKeys } from '@/shared/api/queryKeys'
import { mcpTokensApi } from '@/shared/api/mcpTokensApi'
import { describeImportFailure, workflowsApi } from '@/shared/api/workflowsApi'
import { SPRING, useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { confirm } from '@/shared/ui/confirmStore'
import { ErrorBlock } from '@/shared/ui/ErrorBlock'
import { toast, useToastStore } from '@/shared/ui/toastStore'
import { useNow } from '@/shared/ui/useNow'
import { useOnline } from '@/shared/ui/useOnline'
import { ConnectAiStrip } from './ConnectAiStrip'
import {
  arrangeWorkflows,
  greetingFor,
  parseParams,
  totalsOf,
  uniqueCopyName,
  writeParams,
  type DashboardSort,
  type DashboardView,
} from './dashboardParams'
import { CardSkeletons, EmptyDashboard, NoResults } from './DashboardStates'
import { useDelayedFlag } from '@/shared/ui/useDelayedFlag'
import { LegacyImportBanner } from './LegacyImportBanner'
import { NewWorkflowDialog, type NewWorkflowInput } from './NewWorkflowDialog'
import { Toolbar } from './Toolbar'
import { useWorkflowActions, useWorkflowList } from './useWorkflows'
import { WorkflowCard } from './WorkflowCard'
import { WorkflowRow } from './WorkflowRow'

const ExportDialog = lazy(() =>
  import('@/features/export').then((module) => ({ default: module.ExportDialog })),
)

const VIEW_KEY = 'agentis:v1:dashboard-view'
const STRIP_KEY = 'agentis:v1:connect-ai-dismissed'
const MORPH_LIMIT = 100
const MINUTE_MS = 60_000

function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    return
  }
}

function Counter({ value, label }: { value: number; label: string }) {
  return (
    <span className="whitespace-nowrap">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0, transition: SPRING.snappy }}
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
          className="tabular inline-block"
        >
          {value}
        </motion.span>
      </AnimatePresence>{' '}
      {label}
    </span>
  )
}

function moveFocus(container: HTMLElement, key: string): void {
  const items = [...container.querySelectorAll<HTMLElement>('[data-card-open]')]
  const index = items.findIndex((item) => item === document.activeElement)
  if (index === -1) return
  const firstTop = items[0]?.getBoundingClientRect().top
  const columns = Math.max(
    1,
    items.filter((item) => Math.abs(item.getBoundingClientRect().top - (firstTop ?? 0)) < 4).length,
  )
  const delta =
    key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : key === 'ArrowDown' ? columns : -columns
  items[Math.min(items.length - 1, Math.max(0, index + delta))]?.focus()
}

function countOf(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}

function deletionMessage(workflow: WorkflowSummary): string {
  const agents = countOf(workflow.agentCount, 'agente', 'agentes')
  const skills = countOf(workflow.skillCount, 'skill', 'skills')
  const verb = workflow.agentCount + workflow.skillCount === 1 ? 'será excluído' : 'serão excluídos'
  return `${agents} e ${skills} ${verb}.`
}

export function DashboardPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useSearchParams()
  const session = authClient.useSession()
  const online = useOnline()
  const reduced = useEffectsLevel() === 'reduced'
  const now = useNow(MINUTE_MS)
  const list = useWorkflowList()
  const actions = useWorkflowActions()
  const tokens = useQuery({ queryKey: queryKeys.mcpTokens, queryFn: mcpTokensApi.list })
  const params = useMemo(() => parseParams(search), [search])
  const [view, setViewState] = useState<DashboardView>(() =>
    readStored(VIEW_KEY) === 'list' ? 'list' : 'grid',
  )
  const [dialogKey, setDialogKey] = useState(0)
  const [dialogOpenState, setDialogOpen] = useState(false)
  const dialogOpen = dialogOpenState || search.get('novo') === '1'
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [pending, setPending] = useState<PendingImport | null>(null)
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(new Set())
  const [renameSignals, setRenameSignals] = useState<Record<string, number>>({})
  const [exportOpen, setExportOpen] = useState(false)
  const [exportMounted, setExportMounted] = useState(false)
  const [legacy, setLegacy] = useState<LegacyWorkflow[]>([])
  const [stripDismissed, setStripDismissed] = useState(() => readStored(STRIP_KEY) === '1')
  const gridRef = useRef<HTMLDivElement>(null)

  const items = list.data
  const skeletonVisible = useDelayedFlag(list.isPending)
  const arranged = useMemo(
    () => (items === undefined ? [] : arrangeWorkflows(items, params)),
    [items, params],
  )
  const totals = useMemo(() => totalsOf(items ?? []), [items])
  const morph = !reduced && (items?.length ?? 0) <= MORPH_LIMIT
  const busy = actions.create.isPending || actions.importFile.isPending

  const openDialog = useCallback((): void => {
    setDialogError(null)
    setDialogKey((value) => value + 1)
    setDialogOpen(true)
  }, [])

  const closeDialog = useCallback((): void => {
    setDialogOpen(false)
    setSearch(
      (current) => {
        const next = new URLSearchParams(current)
        next.delete('novo')
        return next
      },
      { replace: true },
    )
  }, [setSearch])

  useEffect(() => {
    let cancelled = false
    void listLegacyWorkflows(getBrowserStorage())
      .then((entries) => {
        if (!cancelled) setLegacy(entries)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => preloadEditorWhenIdle(), [])

  const markFresh = useCallback((id: string): void => {
    setFreshIds((current) => new Set(current).add(id))
    setTimeout(() => {
      setFreshIds((current) => {
        const next = new Set(current)
        next.delete(id)
        return next
      })
    }, 1300)
  }, [])

  function setView(next: DashboardView): void {
    setViewState(next)
    writeStored(VIEW_KEY, next)
  }

  const setQuery = useCallback(
    (value: string): void => {
      setSearch((current) => writeParams(current, { q: value }), { replace: true })
    },
    [setSearch],
  )

  function setSort(value: DashboardSort): void {
    setSearch((current) => writeParams(current, { sort: value }), { replace: true })
  }

  const open = useCallback(
    (id: string): void => {
      void navigate(workflowPath(id))
    },
    [navigate],
  )

  async function create(input: NewWorkflowInput): Promise<void> {
    try {
      const created = await actions.create.mutateAsync({ name: input.name, example: input.example })
      closeDialog()
      open(created.id)
    } catch (cause) {
      setDialogError(errorMessage(cause, 'Não foi possível criar o workflow.'))
    }
  }

  async function createExample(): Promise<void> {
    try {
      const created = await actions.create.mutateAsync({ name: 'Time de exemplo', example: true })
      open(created.id)
    } catch (cause) {
      toast(errorMessage(cause, 'Não foi possível criar o exemplo.'), { kind: 'error' })
    }
  }

  async function duplicate(workflow: WorkflowSummary): Promise<void> {
    const taken = (items ?? []).map((item) => item.name)
    const name = uniqueCopyName(`${workflow.name} (cópia)`.slice(0, LIMITS.name), taken)
    try {
      const copy = await actions.duplicate.mutateAsync({ id: workflow.id, name })
      markFresh(copy.id)
      toast(`Duplicado como «${copy.name}»`, {
        kind: 'success',
        action: {
          label: 'Abrir',
          run: () => {
            open(copy.id)
          },
        },
      })
    } catch {
      return
    }
  }

  async function remove(workflow: WorkflowSummary): Promise<void> {
    const answer = await confirm({
      title: `Excluir «${workflow.name}»?`,
      message: deletionMessage(workflow),
      details: 'Você poderá desfazer logo em seguida.',
      confirmLabel: 'Excluir',
    })
    if (answer !== 'confirm') return
    actions.remove.mutate(workflow.id)
  }

  async function exportWorkflow(workflow: WorkflowSummary): Promise<void> {
    const preparing = toast('Preparando exportação…', { durationMs: 2000 })
    try {
      const detail = await workflowsApi.get(workflow.id)
      const converted = documentToWorkspace(detail.document)
      if (!converted.ok) throw new Error('O documento deste workflow não pôde ser lido.')
      useWorkspaceStore.getState().open(converted.workspace)
      setExportMounted(true)
      setExportOpen(true)
    } catch (cause) {
      toast(errorMessage(cause, 'Não foi possível exportar.'), { kind: 'error' })
    } finally {
      useToastStore.getState().dismiss(preparing)
    }
  }

  const importText = useCallback(async (text: string, byteLength: number): Promise<void> => {
    const parsed = parseAgentFile(text, byteLength)
    if (!parsed.ok) {
      await confirm({
        title: 'Não foi possível importar',
        message: parsed.errors
          .slice(0, 5)
          .map((error) => `• ${error.message}`)
          .join('\n'),
        details: 'Nada foi alterado.',
        confirmLabel: 'Entendi',
        tone: 'neutral',
        hideCancel: true,
      })
      return
    }
    setPending({
      text,
      byteLength,
      workspace: parsed.workspace,
      migratedFrom: parsed.migratedFrom ?? null,
    })
  }, [])

  const importFromDialog = useCallback(async (): Promise<void> => {
    const opened = await getFileGateway().openTextFile({
      filters: AGENT_FILE_FILTERS,
      maxBytes: LIMITS.agentFileBytes,
    })
    if (opened !== null) await importText(opened.text, opened.byteLength)
  }, [importText])

  async function confirmImport(): Promise<void> {
    if (pending === null) return
    try {
      const result = await actions.importFile.mutateAsync(pending.text)
      setPending(null)
      markFresh(result.summary.id)
      toast(`Workflow «${result.summary.name}» importado`, { kind: 'success' })
    } catch (cause) {
      await confirm({
        title: 'Não foi possível importar',
        message: describeImportFailure(cause)
          .map((line) => `• ${line}`)
          .join('\n'),
        details: 'Nada foi alterado.',
        confirmLabel: 'Entendi',
        tone: 'neutral',
        hideCancel: true,
      })
    }
  }

  function renameWorkflow(workflow: WorkflowSummary, name: string): void {
    actions.rename.mutate({ id: workflow.id, name })
  }

  function onGridKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (!(event.target instanceof HTMLElement)) return
    if (event.target.tagName === 'INPUT') return
    const card = event.target.closest<HTMLElement>('[data-workflow-id]')
    if (card === null) return
    if (event.key.startsWith('Arrow')) {
      event.preventDefault()
      if (gridRef.current !== null) moveFocus(gridRef.current, event.key)
      return
    }
    const workflow = arranged.find((item) => item.id === card.dataset.workflowId)
    if (workflow === undefined || !online) return
    if (event.key === 'F2') {
      event.preventDefault()
      setRenameSignals((current) => ({
        ...current,
        [workflow.id]: (current[workflow.id] ?? 0) + 1,
      }))
    } else if (event.key === 'Delete') {
      event.preventDefault()
      void remove(workflow)
    }
  }

  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent): void {
      if (event.key.toLowerCase() !== 'n' || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      )
        return
      if (!online) return
      event.preventDefault()
      openDialog()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [online, openDialog])

  const name = session.data?.user.name ?? ''
  const hasAny = (items?.length ?? 0) > 0
  const noMatch = hasAny && arranged.length === 0
  const showStrip =
    !stripDismissed && tokens.isSuccess && tokens.data.length === 0 && hasAny && !noMatch
  const Item = view === 'grid' ? WorkflowCard : WorkflowRow

  return (
    <div className="mx-auto flex w-full max-w-(--content-max) flex-col gap-5 px-4 pt-6 pb-28 md:px-6 md:pb-6 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight">
            {greetingFor(new Date().getHours(), name)}
          </h1>
          <p className="text-text-2 mt-0.5 flex flex-wrap gap-x-2 text-[13px]" aria-live="off">
            {items === undefined ? (
              <span>Carregando seus workflows…</span>
            ) : (
              <>
                <Counter
                  value={totals.workflows}
                  label={totals.workflows === 1 ? 'workflow' : 'workflows'}
                />
                <span aria-hidden="true">·</span>
                <Counter value={totals.agents} label={totals.agents === 1 ? 'agente' : 'agentes'} />
                <span aria-hidden="true">·</span>
                <Counter value={totals.skills} label={totals.skills === 1 ? 'skill' : 'skills'} />
              </>
            )}
          </p>
        </div>
        {hasAny && (
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              disabled={!online || busy}
              onClick={() => void importFromDialog()}
              className="h-10 px-0 md:px-3 pointer-coarse:h-11"
            >
              <FileUp size={14} aria-hidden="true" />
              Importar .agent
            </Button>
            <Button
              variant="accent"
              disabled={!online || busy}
              onClick={openDialog}
              className="hidden h-10 md:inline-flex"
            >
              <Plus size={14} aria-hidden="true" />
              Novo workflow
            </Button>
          </div>
        )}
      </header>

      <AnimatePresence initial={false}>
        {!online && (
          <motion.div
            key="offline"
            variants={reduced ? variants.reducedFade : variants.bannerDrop}
            initial="hidden"
            animate="visible"
            exit="exit"
            role="status"
            className="bg-surface-2 border-warn/40 text-warn flex items-center gap-2 rounded-lg border px-4 py-2.5 text-[13px]"
          >
            <WifiOff size={15} aria-hidden="true" />
            Sem conexão. Mostrando a última lista.
          </motion.div>
        )}
        {legacy.length > 0 && (
          <LegacyImportBanner
            key="legacy"
            entries={legacy}
            onDone={() => {
              setLegacy([])
            }}
          />
        )}
        {showStrip && (
          <ConnectAiStrip
            key="strip"
            onDismiss={() => {
              writeStored(STRIP_KEY, '1')
              setStripDismissed(true)
            }}
          />
        )}
      </AnimatePresence>

      {(hasAny || list.isPending) && (
        <Toolbar
          query={params.q}
          sort={params.sort}
          view={view}
          onQuery={setQuery}
          onSort={setSort}
          onView={setView}
        />
      )}

      {list.isError && (
        <ErrorBlock
          message={errorMessage(list.error, 'Não foi possível carregar seus workflows.')}
          retrying={list.isFetching}
          onRetry={() => {
            void list.refetch()
          }}
        />
      )}

      {list.isPending ? (
        <CardSkeletons visible={skeletonVisible} />
      ) : !hasAny && !list.isError ? (
        <EmptyDashboard
          busy={busy || !online}
          onCreate={openDialog}
          onExample={() => void createExample()}
          onImport={() => void importFromDialog()}
        />
      ) : noMatch ? (
        <NoResults
          query={params.q}
          onClear={() => {
            setQuery('')
          }}
        />
      ) : (
        <LayoutGroup>
          <motion.div
            ref={gridRef}
            onKeyDown={onGridKeyDown}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.2 } }}
            className={
              view === 'grid'
                ? 'grid grid-cols-1 gap-4 min-[520px]:grid-cols-[repeat(auto-fill,minmax(280px,1fr))]'
                : 'flex flex-col gap-2'
            }
          >
            {view === 'grid' && params.q === '' && (
              <button
                type="button"
                disabled={!online}
                onClick={openDialog}
                className="border-border-strong text-text-2 hover:text-text group hidden min-h-48 flex-col min-[640px]:flex items-center justify-center gap-2 rounded-xl border border-dashed text-[13px] transition duration-(--dur-fast) ease-(--ease) hover:border-[color-mix(in_srgb,var(--color-agent)_55%,var(--color-border))] disabled:opacity-50"
              >
                <Plus
                  size={22}
                  className="transition-transform duration-(--dur-fast) group-hover:-translate-y-px"
                  aria-hidden="true"
                />
                Novo workflow
              </button>
            )}
            <AnimatePresence initial={false}>
              {arranged.map((workflow) => (
                <Item
                  key={workflow.id}
                  workflow={workflow}
                  now={now}
                  morph={morph}
                  fresh={freshIds.has(workflow.id)}
                  readOnly={!online}
                  renameSignal={renameSignals[workflow.id] ?? 0}
                  onRename={(next) => {
                    renameWorkflow(workflow, next)
                  }}
                  handlers={{
                    onOpen: () => {
                      open(workflow.id)
                    },
                    onRename: () => {
                      setRenameSignals((current) => ({
                        ...current,
                        [workflow.id]: (current[workflow.id] ?? 0) + 1,
                      }))
                    },
                    onDuplicate: () => void duplicate(workflow),
                    onExport: () => void exportWorkflow(workflow),
                    onDelete: () => void remove(workflow),
                  }}
                />
              ))}
            </AnimatePresence>
          </motion.div>
        </LayoutGroup>
      )}

      <NewWorkflowDialog
        key={dialogKey}
        open={dialogOpen}
        busy={actions.create.isPending}
        error={dialogError}
        onClose={closeDialog}
        onCreate={(input) => void create(input)}
      />
      <ImportDialog
        pending={pending}
        currentName=""
        modes={['new']}
        onConfirm={confirmImport}
        onCancel={() => {
          setPending(null)
        }}
      />
      <DropOverlay
        onAgentFile={(text, byteLength) => {
          void importText(text, byteLength)
        }}
      />
      {exportMounted && (
        <Suspense fallback={null}>
          <ExportDialog
            open={exportOpen}
            initialMode="zip"
            onClose={() => {
              setExportOpen(false)
              useWorkspaceStore.getState().close()
            }}
            onFocusNode={() => undefined}
          />
        </Suspense>
      )}
    </div>
  )
}
