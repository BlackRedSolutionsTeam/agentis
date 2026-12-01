import { AnimatePresence, motion } from 'motion/react'
import { useId, useState } from 'react'
import { EXPORT_TARGET_LABEL, type ExportTargetId } from '@agentis/core'
import { COVERAGE_LEVEL_LABEL, coverageFor, type CoverageLevel } from '@agentis/core/export'
import { DURATION, EASE, STAGGER, useEffectsLevel } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { useMediaQuery } from '@/shared/ui/useMediaQuery'

const LEVEL_STYLE: Record<CoverageLevel, string> = {
  yes: 'bg-ok/10 text-ok border-ok/30',
  blocks: 'bg-ok/10 text-ok border-ok/30',
  detects: 'bg-info/10 text-info border-info/30',
  protocol: 'bg-warn/10 text-warn border-warn/30',
  unavailable: 'bg-err/10 text-err border-err/30',
}

const MODE_ROWS = new Set(['central', 'sessions'])
const NARROW_QUERY = '(max-width: 639px)'
const LEGEND =
  'Bloqueia = impede a edição indevida · Detecta depois = avisa depois que mexeram · Só protocolo = o agente precisa obedecer, nada o impede'

export function CoverageBadge({ level, note }: { level: CoverageLevel; note?: string }) {
  return (
    <span
      title={note}
      className={cn(
        'inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap',
        LEVEL_STYLE[level],
      )}
    >
      {COVERAGE_LEVEL_LABEL[level]}
    </span>
  )
}

function NoteBadge({ level, note }: { level: CoverageLevel; note: string }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen(!open)
        }}
        className="focus-visible:outline-agent inline-flex items-center rounded-md transition-opacity duration-(--dur-fast) ease-(--ease) hover:opacity-80 focus-visible:outline-2 max-sm:min-h-9"
      >
        <CoverageBadge level={level} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.p
            id={id}
            key="note"
            initial={{ opacity: 0, height: 0 }}
            animate={{
              opacity: 1,
              height: 'auto',
              transition: { duration: reduced ? 0.08 : DURATION.base, ease: EASE.standard },
            }}
            exit={{
              opacity: 0,
              height: 0,
              transition: { duration: reduced ? 0.08 : DURATION.fast, ease: EASE.exit },
            }}
            className="text-text-3 overflow-hidden text-[11px] leading-snug"
          >
            {note}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}

function enterMotion(reduced: boolean, index: number) {
  return {
    initial: { opacity: 0, y: reduced ? 0 : 6 },
    animate: {
      opacity: 1,
      y: 0,
      transition: reduced
        ? { duration: 0.08 }
        : {
            duration: DURATION.base,
            ease: EASE.standard,
            delay: (Math.min(index, STAGGER.maxItems) * STAGGER.listStepMs) / 1000,
          },
    },
    exit: {
      opacity: 0,
      transition: { duration: reduced ? 0.08 : DURATION.fast, ease: EASE.exit },
    },
  }
}

interface CoverageTableProps {
  targets: readonly ExportTargetId[]
  hasDelegation: boolean
  board: boolean
}

export function CoverageTable({ targets, hasDelegation, board }: CoverageTableProps) {
  const captionId = useId()
  const reduced = useEffectsLevel() === 'reduced'
  const narrow = useMediaQuery(NARROW_QUERY)
  const rows = coverageFor(targets).filter((row) => (MODE_ROWS.has(row.id) ? hasDelegation : board))
  if (targets.length === 0 || rows.length === 0) return null
  return (
    <div className="border-border bg-surface-2 rounded-lg border">
      <p
        id={captionId}
        className="text-text-3 px-3 pt-2 font-mono text-[11px] font-medium tracking-[0.04em] uppercase"
      >
        Garantia por ferramenta
      </p>
      {narrow ? (
        <ul aria-labelledby={captionId} className="flex flex-col gap-2 p-2">
          {targets.map((target) => (
            <li key={target} className="border-border bg-surface-1 rounded-md border px-3 py-2">
              <h4 className="text-[13px] font-semibold">{EXPORT_TARGET_LABEL[target]}</h4>
              <ul className="mt-1 flex flex-col">
                <AnimatePresence initial={false}>
                  {rows.map((row, index) => {
                    const cell = row.cells.find((item) => item.target === target)?.cell
                    if (cell === undefined) return null
                    return (
                      <motion.li
                        key={row.id}
                        {...enterMotion(reduced, index)}
                        className="border-border flex flex-col gap-0.5 border-t py-1.5 first:border-t-0"
                      >
                        <span className="text-text-2 text-xs">{row.label}</span>
                        <NoteBadge level={cell.level} note={cell.note} />
                      </motion.li>
                    )
                  })}
                </AnimatePresence>
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <table aria-labelledby={captionId} className="w-full text-left text-xs">
          <thead>
            <tr className="text-text-3">
              <th scope="col" className="px-3 py-1.5 font-medium">
                <span className="sr-only">Garantia</span>
              </th>
              {targets.map((target) => (
                <th key={target} scope="col" className="px-2 py-1.5 font-medium whitespace-nowrap">
                  {EXPORT_TARGET_LABEL[target]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {rows.map((row, index) => (
                <motion.tr
                  key={row.id}
                  {...enterMotion(reduced, index)}
                  className="border-border border-t align-top"
                >
                  <th scope="row" className="text-text-2 px-3 py-1.5 font-normal">
                    {row.label}
                  </th>
                  {row.cells.map(({ target, cell }) => (
                    <td key={target} className="px-2 py-1.5">
                      <NoteBadge level={cell.level} note={cell.note} />
                    </td>
                  ))}
                </motion.tr>
              ))}
            </AnimatePresence>
          </tbody>
        </table>
      )}
      <p className="text-text-3 border-border border-t px-3 py-2 text-[11px] leading-snug">
        {LEGEND}
      </p>
    </div>
  )
}
