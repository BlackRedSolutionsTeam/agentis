import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, FolderTree, PackageOpen } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import {
  EXPORT_TARGET_IDS,
  type ExportOptionsPatch,
  type ExportTargetId,
  type Issue,
  type Workspace,
} from '@agentis/core'
import { DURATION, EASE, useEffectsLevel } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { DestinationCard } from './DestinationCard'
import {
  boardLevelOf,
  buildFileTreePreview,
  EXPORT_TARGETS,
  sessionsAvailableIn,
  type ExportFile,
} from '@agentis/core/export'
import { CoverageTable } from './CoverageTable'
import { DelegationOptions } from './DelegationOptions'
import { BlockingIssues, WarningList } from './ExportIssues'
import { FileTree } from './FileTree'
import type { ZipPlan } from './planZip'

const NO_FILES: readonly ExportFile[] = []
const PREVIEW_LIMIT = 12000

interface HighlightState {
  files: readonly ExportFile[]
  paths: ReadonlySet<string>
  highlighted: ReadonlySet<string>
}

interface ExportZipPanelProps {
  workspace: Workspace
  targets: readonly ExportTargetId[]
  plan: ZipPlan
  onToggleTarget: (id: ExportTargetId) => void
  onSetTargets: (ids: readonly ExportTargetId[]) => void
  onPickIssue: (issue: Issue) => void
  onChangeOptions: (patch: ExportOptionsPatch) => void
}

export function ExportZipPanel({
  workspace,
  targets,
  plan,
  onToggleTarget,
  onSetTargets,
  onPickIssue,
  onChangeOptions,
}: ExportZipPanelProps) {
  const files = plan.bundle?.files ?? NO_FILES
  const [seen, setSeen] = useState<HighlightState>({
    files,
    paths: new Set(files.map((file) => file.path)),
    highlighted: new Set(),
  })
  if (seen.files !== files) {
    const paths = new Set(files.map((file) => file.path))
    setSeen({
      files,
      paths,
      highlighted: new Set([...paths].filter((path) => !seen.paths.has(path))),
    })
  }

  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const nodes = useMemo(() => buildFileTreePreview(files), [files])
  const selectedFile = files.find((file) => file.path === selectedPath)
  const allSelected = targets.length === EXPORT_TARGET_IDS.length
  const { exportOptions } = workspace
  const hasDelegation = workspace.delegations.length > 0
  const sessionsMode = hasDelegation && exportOptions.delegationMode === 'sessions'
  const warningCount = plan.bundle?.warnings.length ?? 0
  const coverageRef = useRef<HTMLDivElement>(null)
  const reduced = useEffectsLevel() === 'reduced'

  function showCoverage(): void {
    coverageRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 content-start gap-4 overflow-y-auto px-6 pb-3 max-sm:px-4 sm:grid-cols-[300px_1fr] sm:overflow-visible">
      <div className="flex flex-col gap-3 pr-1 pb-2 sm:min-h-0 sm:overflow-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-text-3 font-mono text-[11px] font-medium tracking-[0.04em] uppercase">
            Destinos
          </h3>
          <Button
            variant="ghost"
            className="h-8 px-2 text-xs"
            onClick={() => {
              onSetTargets(allSelected ? [] : EXPORT_TARGET_IDS)
            }}
          >
            {allSelected ? 'Limpar' : 'Selecionar tudo'}
          </Button>
        </div>
        <div role="group" aria-label="Destinos" className="flex flex-col gap-2">
          {EXPORT_TARGETS.map((target) => (
            <DestinationCard
              key={target.id}
              target={target}
              selected={targets.includes(target.id)}
              warnings={plan.bundle?.warnings.filter((warning) => warning.target === target.id)}
              delegationLabel={
                sessionsMode && !sessionsAvailableIn(target.id)
                  ? 'Delegação: despacho central'
                  : null
              }
              boardLevel={exportOptions.board ? boardLevelOf(target.id) : null}
              onToggle={() => {
                onToggleTarget(target.id)
              }}
            />
          ))}
        </div>
        <DelegationOptions
          options={exportOptions}
          hasDelegation={hasDelegation}
          codexSelected={targets.includes('codex')}
          onChange={onChangeOptions}
        />
        <p className="text-text-3 bg-surface-2 border-border mt-auto rounded-md border px-2.5 py-1.5 font-mono text-[11px]">
          O arquivo .agent sempre vai junto no zip
        </p>
      </div>

      <div className="flex flex-col gap-2 pr-1 sm:min-h-0 sm:overflow-y-auto">
        {plan.blocking.length > 0 ? (
          <BlockingIssues issues={plan.blocking} onPick={onPickIssue} />
        ) : (
          <>
            <h3 className="text-text-3 font-mono text-[11px] font-medium tracking-[0.04em] uppercase">
              Prévia dos arquivos
            </h3>
            <WarningList warnings={plan.bundle?.warnings ?? []} />
            <div className="bg-surface-2 border-border flex min-h-28 flex-1 flex-col overflow-hidden rounded-lg border">
              {files.length === 0 ? (
                <div className="text-text-3 flex flex-1 flex-col items-center justify-center gap-2 text-xs">
                  <PackageOpen size={22} aria-hidden="true" />
                  Escolha pelo menos um destino
                </div>
              ) : (
                <div className="min-h-0 flex-1 overflow-auto p-1.5">
                  <FileTree
                    nodes={nodes}
                    highlighted={seen.highlighted}
                    selectedPath={selectedPath}
                    onSelectFile={setSelectedPath}
                  />
                </div>
              )}
              <AnimatePresence initial={false}>
                {selectedFile !== undefined && (
                  <motion.div
                    key="preview"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{
                      opacity: 1,
                      height: 150,
                      transition: { duration: DURATION.base, ease: EASE.standard },
                    }}
                    exit={{
                      opacity: 0,
                      height: 0,
                      transition: { duration: DURATION.fast, ease: EASE.exit },
                    }}
                    className="border-border bg-surface-1 shrink-0 overflow-hidden border-t"
                  >
                    <p className="text-text-3 flex items-center gap-1.5 px-3 pt-2 font-mono text-[11px]">
                      <FolderTree size={12} aria-hidden="true" />
                      {selectedFile.path}
                    </p>
                    <pre className="text-text-2 h-[112px] overflow-auto px-3 py-1.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap">
                      {selectedFile.content.slice(0, PREVIEW_LIMIT)}
                      {selectedFile.content.length > PREVIEW_LIMIT ? '\n…' : ''}
                    </pre>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <div ref={coverageRef} className="shrink-0 scroll-mt-2">
              <CoverageTable
                targets={targets}
                hasDelegation={hasDelegation}
                board={exportOptions.board}
              />
            </div>
          </>
        )}
      </div>

      {plan.blocking.length === 0 && (
        <button
          type="button"
          onClick={showCoverage}
          className="bg-surface-2 border-border-strong text-text-2 hover:text-text sticky bottom-0 z-10 flex h-11 w-full items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors duration-(--dur-fast) ease-(--ease) active:scale-[.99] sm:hidden"
        >
          <span className={warningCount > 0 ? 'text-warn' : 'text-text-3'}>
            {warningCount === 1 ? '1 aviso' : `${warningCount} avisos`}
          </span>
          <span aria-hidden="true">·</span>
          Garantia por ferramenta
          <ChevronDown size={14} className="ml-auto" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
