import { useCallback, useState } from 'react'
import { LIMITS } from '@agentis/core'
import {
  formatErrorsForDialog,
  parseAgentFile,
  type AgentFileError,
} from '@agentis/core/agent-file'
import type { PendingImport } from '@/features/import'
import { AGENT_FILE_FILTERS, getFileGateway, useWorkspaceStore } from '@/features/workspace'
import { DURATION, useEffectsStore } from '@/shared/motion'
import { confirm } from '@/shared/ui/confirmStore'
import { toast } from '@/shared/ui/toastStore'

export interface EditorImport {
  pendingImport: PendingImport | null
  importFromDialog: () => Promise<void>
  importFromText: (text: string, byteLength: number) => Promise<void>
  confirmImport: () => Promise<void>
  dismissImport: () => void
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function showImportErrors(errors: AgentFileError[]): Promise<void> {
  const { shown, hidden } = formatErrorsForDialog(errors, 5)
  const lines = shown.map((error) => `• ${error.message}`)
  if (hidden > 0) lines.push(`… e mais ${hidden}.`)
  await confirm({
    title: 'Não foi possível importar',
    message: lines.join('\n'),
    details: 'Nada foi alterado.',
    confirmLabel: 'Entendi',
    tone: 'neutral',
    hideCancel: true,
  })
}

export function useEditorImport(onReplaced: () => void): EditorImport {
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null)

  const importFromText = useCallback(async (text: string, byteLength: number): Promise<void> => {
    const parsed = parseAgentFile(text, byteLength)
    if (!parsed.ok) {
      await showImportErrors(parsed.errors)
      return
    }
    setPendingImport({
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
    if (opened === null) return
    await importFromText(opened.text, opened.byteLength)
  }, [importFromText])

  const confirmImport = useCallback(async (): Promise<void> => {
    if (pendingImport === null) return
    const current = useWorkspaceStore.getState().workspace
    if (current === null) return
    const answer = await confirm({
      title: `Substituir «${current.name}»?`,
      message: `Os agentes, skills e ligações de «${current.name}» serão trocados pelos do arquivo.`,
      details: 'Dá para desfazer com ⌘Z enquanto o Agentis estiver aberto.',
      confirmLabel: 'Substituir',
    })
    if (answer !== 'confirm') return
    const reduced = useEffectsStore.getState().preference === 'reduced'
    await sleep(reduced ? 0 : DURATION.fast * 1000)
    useWorkspaceStore.getState().commitWorkspace({
      ...pendingImport.workspace,
      id: current.id,
      name: current.name,
      updatedAt: new Date().toISOString(),
    })
    const { revision } = useWorkspaceStore.getState()
    setPendingImport(null)
    onReplaced()
    toast(`Workflow «${current.name}» substituído`, {
      kind: 'success',
      action: {
        label: 'Desfazer',
        run: () => {
          if (useWorkspaceStore.getState().undoIfRevision(revision)) onReplaced()
          else toast('Já houve outras alterações; use ⌘Z.')
        },
      },
    })
  }, [pendingImport, onReplaced])

  const dismissImport = useCallback((): void => {
    setPendingImport(null)
  }, [])

  return { pendingImport, importFromDialog, importFromText, confirmImport, dismissImport }
}
