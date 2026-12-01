import { AnimatePresence, motion } from 'motion/react'
import { CircleAlert, ChevronRight, TriangleAlert } from 'lucide-react'
import { useCallback, useState, type UIEvent } from 'react'
import type { Issue } from '@agentis/core'
import { EXPORT_TARGET_LABEL } from '@agentis/core'
import { DURATION, EASE } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import type { ExportWarning } from '@agentis/core/export'

interface BlockingIssuesProps {
  issues: readonly Issue[]
  onPick: (issue: Issue) => void
}

export function BlockingIssues({ issues, onPick }: BlockingIssuesProps) {
  return (
    <div role="alert" className="border-err/40 bg-err/5 flex min-h-0 flex-col rounded-lg border">
      <p className="text-err flex items-center gap-2 px-3 pt-3 text-[13px] font-semibold">
        <CircleAlert size={15} aria-hidden="true" />
        {issues.length === 1
          ? '1 problema impede de exportar'
          : `${issues.length} problemas impedem de exportar`}
      </p>
      <p className="text-text-2 px-3 pt-1 pb-2 text-xs">
        Clique em um item para ir até o nó e corrigir.
      </p>
      <ul className="flex min-h-0 flex-col gap-0.5 overflow-auto px-1.5 pb-1.5">
        {issues.map((issue, index) => (
          <li key={`${issue.code}-${issue.target.id}-${index}`}>
            <button
              type="button"
              disabled={issue.target.kind === 'workspace'}
              onClick={() => {
                onPick(issue)
              }}
              className="hover:bg-err/10 flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors duration-(--dur-fast)"
            >
              <span className="text-text-2 flex-1">{issue.message}</span>
              {issue.target.kind !== 'workspace' && (
                <ChevronRight size={14} className="text-text-3 mt-px shrink-0" aria-hidden="true" />
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

interface WarningListProps {
  warnings: readonly ExportWarning[]
}

function groupWarnings(
  warnings: readonly ExportWarning[],
): { label: string | null; items: ExportWarning[] }[] {
  const general = warnings.filter((warning) => warning.target === undefined)
  const targets = [...new Set(warnings.flatMap((warning) => warning.target ?? []))]
  return [
    ...(general.length > 0 ? [{ label: null, items: general }] : []),
    ...targets.map((target) => ({
      label: EXPORT_TARGET_LABEL[target],
      items: warnings.filter((warning) => warning.target === target),
    })),
  ]
}

const FADE_TOLERANCE = 4

function hasMoreBelow(element: HTMLElement): boolean {
  return element.scrollHeight - element.scrollTop - element.clientHeight > FADE_TOLERANCE
}

export function WarningList({ warnings }: WarningListProps) {
  const [open, setOpen] = useState(false)
  const [more, setMore] = useState(false)
  const measure = useCallback((element: HTMLDivElement | null) => {
    if (element !== null) setMore(hasMoreBelow(element))
  }, [])
  function onScroll(event: UIEvent<HTMLDivElement>): void {
    setMore(hasMoreBelow(event.currentTarget))
  }
  if (warnings.length === 0) return null
  const groups = groupWarnings(warnings)
  return (
    <div className="border-warn/30 bg-warn/5 rounded-lg border">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open)
        }}
        className="text-warn flex h-8 w-full items-center gap-2 px-3 text-xs font-semibold"
      >
        <TriangleAlert size={14} aria-hidden="true" />
        {warnings.length === 1 ? '1 aviso' : `${warnings.length} avisos`}
        <span className="text-text-3 font-normal">não bloqueiam a exportação</span>
        <ChevronRight
          size={14}
          aria-hidden="true"
          className={cn(
            'ml-auto transition-transform duration-(--dur-fast) ease-(--ease)',
            open && 'rotate-90',
          )}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="warnings"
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
            className="relative overflow-hidden"
          >
            <div
              ref={measure}
              onScroll={onScroll}
              className="text-text-2 max-h-56 space-y-2 overflow-auto pr-3 pb-2 pl-4 text-xs"
            >
              {groups.map((group) => (
                <section key={group.label ?? 'geral'}>
                  {group.label !== null && (
                    <h4 className="text-warn mb-1 font-mono text-[11px] font-medium tracking-[0.04em] uppercase">
                      {group.label}
                    </h4>
                  )}
                  <ul className="list-disc space-y-1 pl-4">
                    {group.items.map((warning) => (
                      <li
                        key={`${warning.code}-${warning.target ?? ''}-${warning.path ?? ''}-${warning.message}`}
                      >
                        {warning.message}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
            <div
              aria-hidden="true"
              className={cn(
                'from-surface-1 pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t to-transparent transition-opacity duration-(--dur) ease-(--ease)',
                more ? 'opacity-100' : 'opacity-0',
              )}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
