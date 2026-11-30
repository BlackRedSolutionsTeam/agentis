import { AnimatePresence, motion } from 'motion/react'
import { FolderTree, PackageOpen } from 'lucide-react'
import { useMemo, useState } from 'react'
import { EXPORT_TARGET_IDS, type ExportTargetId, type Issue } from '@agentis/core'
import { DURATION, EASE } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { DestinationCard } from './DestinationCard'
import { buildFileTreePreview, EXPORT_TARGETS, type ExportFile } from '@agentis/core/export'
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
  targets: readonly ExportTargetId[]
  plan: ZipPlan
  onToggleTarget: (id: ExportTargetId) => void
  onSetTargets: (ids: readonly ExportTargetId[]) => void
  onPickIssue: (issue: Issue) => void
}

export function ExportZipPanel({
  targets,
  plan,
  onToggleTarget,
  onSetTargets,
  onPickIssue,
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

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[280px_1fr] gap-4 px-6 pb-3">
      <div className="flex min-h-0 flex-col gap-2">
        <div className="flex items-center justify-between">
          <h3 className="text-text-3 font-mono text-[11px] font-medium tracking-[0.04em] uppercase">
            Destinos
          </h3>
          <Button
            variant="ghost"
            className="h-6 px-2 text-xs"
            onClick={() => {
              onSetTargets(allSelected ? [] : EXPORT_TARGET_IDS)
            }}
          >
            {allSelected ? 'Limpar' : 'Selecionar tudo'}
          </Button>
        </div>
        <div
          role="group"
          aria-label="Destinos"
          className="flex min-h-0 flex-col gap-2 overflow-auto pb-6 [mask-image:linear-gradient(to_bottom,black_calc(100%-28px),transparent)]"
        >
          {EXPORT_TARGETS.map((target) => (
            <DestinationCard
              key={target.id}
              target={target}
              selected={targets.includes(target.id)}
              warnings={plan.bundle?.warnings.filter((warning) => warning.target === target.id)}
              onToggle={() => {
                onToggleTarget(target.id)
              }}
            />
          ))}
        </div>
        <p className="text-text-3 bg-surface-2 border-border mt-auto rounded-md border px-2.5 py-1.5 font-mono text-[11px]">
          O arquivo .agent sempre vai junto no zip
        </p>
      </div>

      <div className="flex min-h-0 flex-col gap-2">
        {plan.blocking.length > 0 ? (
          <BlockingIssues issues={plan.blocking} onPick={onPickIssue} />
        ) : (
          <>
            <h3 className="text-text-3 font-mono text-[11px] font-medium tracking-[0.04em] uppercase">
              Prévia dos arquivos
            </h3>
            <WarningList warnings={plan.bundle?.warnings ?? []} />
            <div className="bg-surface-2 border-border flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border">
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
          </>
        )}
      </div>
    </div>
  )
}
