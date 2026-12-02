import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Workspace } from '@agentis/core'
import {
  createWorkflowSync,
  documentToWorkspace,
  useAutosave,
  useWorkspaceStore,
  type AutosaveSnapshot,
  type SaveStatus,
  type WorkflowSync,
} from '@/features/workspace'
import type { EditSource, RemoteEvent } from '@/shared/api/contract'
import { errorMessage, getClientId, isApiError } from '@/shared/api/http'
import { queryKeys } from '@/shared/api/queryKeys'
import { cacheSavedWorkflow } from '@/shared/api/workflowCache'
import { workflowListQuery } from '@/shared/api/workflowList'
import { workflowsApi } from '@/shared/api/workflowsApi'
import { toast } from '@/shared/ui/toastStore'
import { applyRemoteWorkspace } from './applyRemote'
import {
  aiPresenceAt,
  decideRemoteAction,
  describeDiff,
  diffWorkspaces,
  remoteActorLabel,
  type AiPresence,
} from './remoteSync'
import { createWatcher } from './remoteWatcher'

export type EditorPhase = 'loading' | 'ready' | 'error' | 'missing'

export interface ConflictState {
  reason: 'save' | 'remote'
  source: EditSource
  clientName: string | null
}

export interface EditorSession {
  phase: EditorPhase
  error: string | null
  retry: () => void
  saveSnapshot: AutosaveSnapshot
  flush: () => Promise<void>
  saveStatus: () => SaveStatus
  conflict: ConflictState | null
  resolveConflict: (mode: 'reload' | 'keep') => Promise<void>
  previewConflict: () => Promise<string>
  aiPresence: AiPresence
  aiChanges: number
  readOnly: boolean
}

const NO_SNAPSHOT: AutosaveSnapshot = { status: 'idle', error: null, savedAt: null }
const AI_BURST_GAP_MS = 4000

function isAiSource(source: EditSource): boolean {
  return source === 'mcp'
}

export function useEditorSession(workflowId: string): EditorSession {
  const [phase, setPhase] = useState<EditorPhase>('loading')
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [sync, setSync] = useState<WorkflowSync | null>(null)
  const [remoteConflict, setRemoteConflict] = useState<ConflictState | null>(null)
  const [aiLastAt, setAiLastAt] = useState<number | null>(null)
  const [aiChanges, setAiChanges] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [readOnly, setReadOnly] = useState(false)

  const queryClient = useQueryClient()
  const { snapshot, flush, cancel, resume, status } = useAutosave(readOnly ? null : sync, () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.workflows })
  })
  const onLinked = useCallback(() => {
    cancel()
    toast(
      'Este workflow virou uma cópia da comunidade e só recebe as atualizações do autor. Desvincule para editar.',
      { kind: 'error' },
    )
    void queryClient.invalidateQueries({ queryKey: queryKeys.workflows })
    setPhase('loading')
    setAttempt((value) => value + 1)
  }, [cancel, queryClient])
  const onLinkedRef = useRef(onLinked)
  const snapshotRef = useRef(snapshot)
  const syncRef = useRef(sync)
  const aiBurstRef = useRef<{ at: number; count: number }>({ at: 0, count: 0 })
  useEffect(() => {
    snapshotRef.current = snapshot
    syncRef.current = sync
    onLinkedRef.current = onLinked
  })

  useEffect(() => {
    let cancelled = false
    const linkedAwareApi = {
      save: (id: string, revision: number, document: unknown, keepalive?: boolean) =>
        workflowsApi.save(id, revision, document, keepalive).catch((cause: unknown) => {
          if (isApiError(cause, 'workflow_linked')) onLinkedRef.current()
          throw cause
        }),
    }
    async function load(): Promise<void> {
      try {
        const [detail, items] = await Promise.all([
          workflowsApi.get(workflowId),
          queryClient.fetchQuery(workflowListQuery).catch(() => null),
        ])
        if (cancelled) return
        const converted = documentToWorkspace(detail.document)
        if (!converted.ok) {
          setError('O documento deste workflow não pôde ser lido.')
          setPhase('error')
          return
        }
        const linked = items?.find((item) => item.id === workflowId)?.community?.kind === 'copy'
        setReadOnly(linked)
        useWorkspaceStore.getState().setReadOnly(linked)
        useWorkspaceStore.getState().open(converted.workspace)
        setSync(
          createWorkflowSync(linkedAwareApi, workflowId, detail.revision, (summary) => {
            cacheSavedWorkflow(queryClient, summary)
          }),
        )
        setPhase('ready')
      } catch (cause) {
        if (cancelled) return
        if (isApiError(cause, 'not_found')) {
          setPhase('missing')
          return
        }
        setError(errorMessage(cause, 'Não foi possível abrir este workflow.'))
        setPhase('error')
      }
    }
    void load()
    return () => {
      cancelled = true
      useWorkspaceStore.getState().close()
    }
  }, [workflowId, attempt, queryClient])

  const fetchRemote = useCallback(async (): Promise<{ workspace: Workspace; revision: number }> => {
    const detail = await workflowsApi.get(workflowId)
    const converted = documentToWorkspace(detail.document)
    if (!converted.ok) throw new Error('O documento remoto não pôde ser lido.')
    return { workspace: converted.workspace, revision: detail.revision }
  }, [workflowId])

  const announceApplied = useCallback(
    (source: EditSource, clientName: string | null, total: number) => {
      const actor = remoteActorLabel(source, clientName ?? undefined)
      if (isAiSource(source)) {
        const burst = aiBurstRef.current
        const at = Date.now()
        const count = at - burst.at < AI_BURST_GAP_MS ? burst.count + total : total
        aiBurstRef.current = { at, count }
        setAiLastAt(at)
        setAiChanges(count)
      }
      if (total < 2) return
      const { revision } = useWorkspaceStore.getState()
      const label = isAiSource(source) ? 'A IA' : actor.charAt(0).toUpperCase() + actor.slice(1)
      toast(`${label} aplicou ${total} alterações`, {
        action: {
          label: 'Desfazer',
          run: () => {
            if (!useWorkspaceStore.getState().undoIfRevision(revision)) {
              toast('Já houve outras alterações; use ⌘Z.')
            }
          },
        },
      })
    },
    [],
  )

  const applyFromServer = useCallback(
    async (source: EditSource, clientName: string | null): Promise<void> => {
      const baseRevision = useWorkspaceStore.getState().revision
      const remote = await fetchRemote()
      const outcome = await applyRemoteWorkspace(remote.workspace, baseRevision)
      if (outcome.status === 'stale') {
        setRemoteConflict({ reason: 'remote', source, clientName })
        return
      }
      syncRef.current?.adopt(remote.revision)
      if (outcome.status === 'applied') announceApplied(source, clientName, outcome.diff.total)
    },
    [fetchRemote, announceApplied],
  )

  const onRemoteEvent = useCallback(
    (event: RemoteEvent) => {
      const current = syncRef.current
      if (current === null) return
      const decision = decideRemoteAction({
        event,
        ownClientId: getClientId(),
        knownRevision: current.revision(),
        saveStatus: snapshotRef.current.status,
      })
      if (decision === 'ignore') return
      if (decision === 'ask') {
        setRemoteConflict({
          reason: 'remote',
          source: event.source,
          clientName: event.clientName ?? null,
        })
        return
      }
      void applyFromServer(event.source, event.clientName ?? null).catch(() => undefined)
    },
    [applyFromServer],
  )

  useEffect(() => {
    if (sync === null) return undefined
    const watcher = createWatcher({
      url: `/api/workflows/${encodeURIComponent(workflowId)}/events`,
      openSource: (url) => new EventSource(url, { withCredentials: true }),
      fetchHead: () => workflowsApi.head(workflowId),
      onEvent: onRemoteEvent,
      onDeleted: () => {
        cancel()
        setSync(null)
        setPhase('missing')
      },
      isVisible: () => document.visibilityState === 'visible',
    })
    watcher.start()
    const onVisible = (): void => {
      if (document.visibilityState !== 'visible') return
      void workflowsApi
        .head(workflowId)
        .then((head) => {
          onRemoteEvent({
            revision: head.revision,
            updatedAt: head.updatedAt,
            source: head.lastEditSource,
          })
        })
        .catch(() => undefined)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      watcher.stop()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [sync, workflowId, onRemoteEvent, cancel])

  useEffect(() => {
    if (aiLastAt === null) return undefined
    const timer = setInterval(() => {
      setNow(Date.now())
    }, 1000)
    return () => {
      clearInterval(timer)
    }
  }, [aiLastAt])

  const saveConflict: ConflictState | null =
    snapshot.status === 'conflict' ? { reason: 'save', source: 'web', clientName: null } : null
  const conflict = saveConflict ?? remoteConflict
  const conflictRef = useRef(conflict)
  useEffect(() => {
    conflictRef.current = conflict
  })

  const resolveConflict = useCallback(
    async (mode: 'reload' | 'keep'): Promise<void> => {
      const current = syncRef.current
      if (current === null) return
      try {
        if (mode === 'reload') {
          cancel()
          await applyFromServer(
            conflictRef.current?.source ?? 'web',
            conflictRef.current?.clientName ?? null,
          )
        } else {
          const head = await workflowsApi.head(workflowId)
          current.adopt(head.revision)
          resume()
        }
        setRemoteConflict(null)
      } catch (cause) {
        toast(errorMessage(cause, 'Não foi possível resolver o conflito.'), { kind: 'error' })
      }
    },
    [applyFromServer, cancel, resume, workflowId],
  )

  const previewConflict = useCallback(async (): Promise<string> => {
    const local = useWorkspaceStore.getState().workspace
    if (local === null) return ''
    const remote = await fetchRemote()
    return describeDiff(diffWorkspaces(local, remote.workspace))
  }, [fetchRemote])

  return {
    phase,
    error,
    retry: () => {
      setPhase('loading')
      setError(null)
      setAttempt((value) => value + 1)
    },
    saveSnapshot: sync === null || readOnly ? NO_SNAPSHOT : snapshot,
    flush,
    saveStatus: status,
    conflict,
    resolveConflict,
    previewConflict,
    aiPresence: aiPresenceAt(aiLastAt, now),
    aiChanges,
    readOnly,
  }
}
