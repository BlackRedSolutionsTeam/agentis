import { AnimatePresence, motion } from 'motion/react'
import { CircleX, PartyPopper, Square } from 'lucide-react'
import type { LiveRun } from '@/shared/api/contract'
import { SPRING } from '@/shared/motion'
import { AGENT_COLOR_HEX } from '@/shared/ui/agentVisuals'

const PIECES = 46
const FALLBACK_COLORS = ['#22d3ee', '#a78bfa', '#f472b6', '#34d399', '#fbbf24']

function seeded(index: number, salt: number): number {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453
  return value - Math.floor(value)
}

export function Confetti({ run }: { run: LiveRun }) {
  const colors =
    run.agents.length > 0
      ? run.agents.map((agent) => AGENT_COLOR_HEX[agent.color])
      : FALLBACK_COLORS
  return (
    <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden" aria-hidden="true">
      {Array.from({ length: PIECES }, (_, index) => (
        <span
          key={index}
          className="live-confetti"
          style={{
            left: `${(seeded(index, 1) * 100).toFixed(2)}%`,
            background: colors[index % colors.length],
            ['--delay' as string]: `${(seeded(index, 2) * 0.6).toFixed(2)}s`,
            ['--fall' as string]: `${(1.8 + seeded(index, 3) * 1.4).toFixed(2)}s`,
            ['--drift' as string]: `${Math.round((seeded(index, 4) - 0.5) * 220)}px`,
            ['--spin' as string]: `${Math.round(360 + seeded(index, 5) * 720)}deg`,
            width: `${6 + Math.round(seeded(index, 6) * 5)}px`,
            height: `${9 + Math.round(seeded(index, 7) * 8)}px`,
          }}
        />
      ))}
    </div>
  )
}

const FINISH = {
  done: { icon: PartyPopper, title: 'Missão cumprida', color: '#34d399' },
  failed: { icon: CircleX, title: 'A execução falhou', color: '#fb7185' },
  cancelled: { icon: Square, title: 'Execução cancelada', color: '#8593b2' },
} as const

export function FinishBanner({ run, reduced }: { run: LiveRun; reduced: boolean }) {
  const meta = run.status === 'running' ? null : FINISH[run.status]
  return (
    <AnimatePresence>
      {meta !== null && (
        <motion.div
          key={run.status}
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={SPRING.soft}
          className="flex items-start gap-3 rounded-2xl border p-4"
          style={{
            borderColor: `${meta.color}55`,
            background: `linear-gradient(120deg, ${meta.color}1c, transparent 70%)`,
          }}
          role="status"
        >
          <motion.span
            initial={reduced ? false : { rotate: -25, scale: 0.4 }}
            animate={{ rotate: 0, scale: 1 }}
            transition={{ ...SPRING.snappy, delay: 0.1 }}
            className="grid size-10 shrink-0 place-items-center rounded-xl"
            style={{ background: `${meta.color}26`, color: meta.color }}
          >
            <meta.icon size={20} aria-hidden="true" />
          </motion.span>
          <div className="min-w-0">
            <p className="font-display text-[15px] font-semibold" style={{ color: meta.color }}>
              {meta.title}
            </p>
            {run.summary.length > 0 && (
              <p className="text-text-2 mt-0.5 text-[13px] leading-relaxed">{run.summary}</p>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
