import { AnimatePresence, motion } from 'motion/react'
import { AlertCircle, Download, Loader2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { serializeAgentFile } from '@agentis/core/agent-file'
import {
  type ExportOptionsPatch,
  type ExportTargetId,
  type Issue,
  type Workspace,
  validateWorkspace,
  APP_INFO,
} from '@agentis/core'
import { AGENT_FILE_FILTERS, getSettingsRepository, useWorkspaceStore } from '@/features/workspace'
import { DURATION, EASE, useEffectsLevel } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { CONTROL_CLASS } from '@/shared/ui/Field'
import { Modal } from '@/shared/ui/Modal'
import { Tabs, type TabItem } from '@/shared/ui/Tabs'
import { toast } from '@/shared/ui/toastStore'
import {
  byteLength,
  defaultBaseName,
  exportFileName,
  fileCountLabel,
  formatBytes,
  zipBundle,
} from '@agentis/core/export'
import { ExportAgentPanel } from './ExportAgentPanel'
import type { ExportMode } from './exportMode'
import { planZip } from './planZip'
import { ExportZipPanel } from './ExportZipPanel'
import { SuccessView } from './SuccessView'
import { useExportSave } from './useExportSave'

const DEFAULT_TARGETS: readonly ExportTargetId[] = ['claude-code']
const ZIP_FILTERS = [{ name: 'Arquivo zip', extensions: ['zip'] }]
const MODE_TABS: readonly TabItem<ExportMode>[] = [
  { id: 'zip', label: '.zip para projeto' },
  { id: 'agent', label: '.agent (backup editável)' },
]

interface ExportDialogProps {
  open: boolean
  onClose: () => void
  onFocusNode: (id: string) => void
  initialMode?: ExportMode
}

export function ExportDialog({
  open,
  onClose,
  onFocusNode,
  initialMode = 'zip',
}: ExportDialogProps) {
  const workspace = useWorkspaceStore((state) => state.workspace)
  const [targets, setTargets] = useState<readonly ExportTargetId[]>(DEFAULT_TARGETS)
  const [last, setLast] = useState(workspace)
  if (workspace !== null && workspace !== last) setLast(workspace)
  const shown = workspace ?? last

  useEffect(() => {
    let cancelled = false
    void getSettingsRepository().then(async (repository) => {
      const settings = await repository.getSettings()
      if (!cancelled && settings.exportTargets.length > 0) setTargets(settings.exportTargets)
    })
    return () => {
      cancelled = true
    }
  }, [])

  function changeTargets(next: readonly ExportTargetId[]): void {
    setTargets(next)
    void getSettingsRepository().then((repository) =>
      repository.updateSettings({ exportTargets: [...next] }),
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Exportar «${shown?.name ?? ''}»`}
      sheetOnMobile
      className="h-[92dvh] max-w-[960px] sm:h-[min(760px,calc(100vh-48px))] 2xl:max-w-[1120px]"
    >
      {shown !== null && (
        <ExportBody
          workspace={shown}
          initialMode={initialMode}
          targets={targets}
          onTargetsChange={changeTargets}
          onClose={onClose}
          onFocusNode={onFocusNode}
        />
      )}
    </Modal>
  )
}

interface ExportBodyProps {
  workspace: Workspace
  initialMode: ExportMode
  targets: readonly ExportTargetId[]
  onTargetsChange: (next: readonly ExportTargetId[]) => void
  onClose: () => void
  onFocusNode: (id: string) => void
}

function ExportBody({
  workspace,
  initialMode,
  targets,
  onTargetsChange,
  onClose,
  onFocusNode,
}: ExportBodyProps) {
  const [mode, setMode] = useState<ExportMode>(initialMode)
  const [baseName, setBaseName] = useState(() => defaultBaseName(workspace.name))
  const [exportedAt] = useState(() => new Date().toISOString())
  const { state, save, reset } = useExportSave()
  const setExportOptions = useWorkspaceStore((state) => state.setExportOptions)
  const reduced = useEffectsLevel() === 'reduced'
  const fallbackName = defaultBaseName(workspace.name)
  const extension = mode === 'zip' ? 'zip' : 'agent'

  const plan = useMemo(
    () => planZip(workspace, targets, exportedAt),
    [workspace, targets, exportedAt],
  )
  const agentText = useMemo(
    () => serializeAgentFile(workspace, { app: APP_INFO, savedAt: exportedAt }),
    [workspace, exportedAt],
  )
  const problemCount = useMemo(
    () => validateWorkspace(workspace).filter((issue) => issue.code !== 'workspace-empty').length,
    [workspace],
  )

  const files = plan.bundle?.files ?? []
  const totalBytes =
    mode === 'zip'
      ? files.reduce((sum, file) => sum + byteLength(file.content), 0)
      : byteLength(agentText)
  const reason = mode === 'zip' ? plan.reason : null
  const saving = state.phase === 'saving'

  function pickIssue(issue: Issue): void {
    if (issue.target.kind === 'workspace') return
    onClose()
    onFocusNode(issue.target.id)
  }

  function changeOptions(patch: ExportOptionsPatch): void {
    setExportOptions(patch)
  }

  function toggleTarget(id: ExportTargetId): void {
    onTargetsChange(targets.includes(id) ? targets.filter((item) => item !== id) : [...targets, id])
  }

  async function submit(): Promise<void> {
    const suggestedName = exportFileName(baseName, extension, fallbackName)
    const result = await save(() => {
      const stamp = new Date().toISOString()
      if (mode === 'agent') {
        const text = serializeAgentFile(workspace, { app: APP_INFO, savedAt: stamp })
        return { suggestedName, data: text, filters: AGENT_FILE_FILTERS }
      }
      const fresh = planZip(workspace, targets, stamp)
      if (fresh.bundle === null) throw new Error(fresh.reason ?? 'Nada para exportar.')
      const folder = suggestedName.slice(0, -'.zip'.length)
      return { suggestedName, data: zipBundle(fresh.bundle, folder), filters: ZIP_FILTERS }
    })
    if (result?.status === 'saved') toast(`Exportado: ${suggestedName}`, { kind: 'success' })
  }

  const primaryLabel = mode === 'zip' ? 'Exportar .zip' : 'Salvar .agent'

  return (
    <AnimatePresence mode="wait" initial={false}>
      {state.phase === 'done' ? (
        <motion.div
          key="done"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: DURATION.base, ease: EASE.standard } }}
          exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <SuccessView
            title="Exportado"
            detail={
              mode === 'zip'
                ? `${fileCountLabel(files.length)} na pasta ${exportFileName(baseName, 'zip', fallbackName).slice(0, -'.zip'.length)}. Mova o conteúdo dela, com as pastas ocultas, para a raiz do projeto.`
                : 'Backup salvo. Importe de novo quando quiser editar.'
            }
            location={state.location}
            onClose={onClose}
          />
        </motion.div>
      ) : (
        <motion.div
          key="form"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: DURATION.base, ease: EASE.standard } }}
          exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <Tabs
            tabs={MODE_TABS}
            value={mode}
            onChange={(next) => {
              reset()
              setMode(next)
            }}
            label="Tipo de exportação"
            className="mt-3 px-6"
          />
          <motion.div
            key={mode}
            role="tabpanel"
            initial={{ opacity: 0, y: reduced ? 0 : 4 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: { duration: DURATION.swap, ease: EASE.standard },
            }}
            className="flex min-h-0 flex-1 flex-col pt-4"
          >
            {mode === 'zip' ? (
              <ExportZipPanel
                workspace={workspace}
                targets={targets}
                plan={plan}
                onToggleTarget={toggleTarget}
                onSetTargets={onTargetsChange}
                onPickIssue={pickIssue}
                onChangeOptions={changeOptions}
              />
            ) : (
              <ExportAgentPanel
                workspace={workspace}
                bytes={byteLength(agentText)}
                problemCount={problemCount}
              />
            )}
          </motion.div>

          <AnimatePresence initial={false}>
            {state.phase === 'error' && (
              <motion.div
                key="error"
                role="alert"
                initial={{ opacity: 0, height: 0 }}
                animate={{
                  opacity: 1,
                  height: 'auto',
                  transition: { duration: DURATION.base, ease: EASE.standard },
                }}
                exit={{
                  opacity: 0,
                  height: 0,
                  transition: { duration: DURATION.fast, ease: EASE.exit },
                }}
                className="overflow-hidden"
              >
                <p className="border-err/40 bg-err/5 text-err mx-6 mb-2 flex items-start gap-2 rounded-md border px-3 py-2 text-xs">
                  <AlertCircle size={14} className="mt-px shrink-0" aria-hidden="true" />
                  <span>Não foi possível salvar: {state.message}</span>
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="border-border flex flex-wrap items-center gap-x-3 gap-y-2 border-t px-6 py-3 max-sm:px-4">
            <span className="tabular text-text-3 shrink-0 font-mono text-xs">
              {reason !== null
                ? '—'
                : `${mode === 'zip' ? `${fileCountLabel(files.length)} · ` : ''}${formatBytes(totalBytes)}`}
            </span>
            <label className="flex min-w-0 flex-1 basis-48 items-center justify-end gap-1.5">
              <span className="sr-only">Nome do arquivo</span>
              <input
                value={baseName}
                onChange={(event) => {
                  setBaseName(event.target.value)
                }}
                placeholder={fallbackName}
                maxLength={80}
                spellCheck={false}
                className={`${CONTROL_CLASS} h-8 min-w-0 max-w-72 flex-1 font-mono text-xs sm:min-w-55`}
              />
              <span className="text-text-3 font-mono text-xs">.{extension}</span>
            </label>
            {reason !== null && (
              <span className="text-text-3 max-w-44 text-right text-[11px] leading-tight">
                {reason}
              </span>
            )}
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              data-autofocus
              disabled={saving || reason !== null}
              onClick={() => {
                void submit()
              }}
            >
              {saving && state.spinner ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <Download size={14} aria-hidden="true" />
              )}
              {saving && state.spinner
                ? 'Gerando…'
                : state.phase === 'error'
                  ? 'Tentar de novo'
                  : primaryLabel}
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
