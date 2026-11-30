import { motion } from 'motion/react'
import { Terminal } from 'lucide-react'
import { EASE, useEffectsLevel } from '@/shared/motion'

export function EnvelopeDrawing() {
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <svg
      width="48"
      height="48"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="text-agent"
    >
      <motion.rect
        x="3"
        y="5"
        width="18"
        height="14"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.6"
        initial={{ pathLength: reduced ? 1 : 0 }}
        animate={{ pathLength: 1, transition: { duration: 0.4, ease: EASE.standard } }}
      />
      <motion.path
        d="m4 7 8 6 8-6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: reduced ? 1 : 0 }}
        animate={{ pathLength: 1, transition: { duration: 0.4, delay: 0.15, ease: EASE.standard } }}
      />
    </svg>
  )
}

export function DevMailHint() {
  if (!import.meta.env.DEV) return null
  return (
    <p className="bg-surface-2 text-text-2 border-border flex items-start gap-2 rounded-md border px-3 py-2 text-xs">
      <Terminal size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
      Em desenvolvimento, o link aparece no console da API.
    </p>
  )
}

interface ResendRingProps {
  seconds: number
  total: number
}

export function ResendRing({ seconds, total }: ResendRingProps) {
  const radius = 9
  const circumference = 2 * Math.PI * radius
  const progress = total === 0 ? 0 : seconds / total
  return (
    <span className="relative inline-grid size-5 place-items-center" aria-hidden="true">
      <svg viewBox="0 0 24 24" className="absolute inset-0 -rotate-90">
        <circle
          cx="12"
          cy="12"
          r={radius}
          fill="none"
          stroke="var(--color-border-strong)"
          strokeWidth="2"
        />
        <circle
          cx="12"
          cy="12"
          r={radius}
          fill="none"
          stroke="var(--color-agent)"
          strokeWidth="2"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - progress)}
          style={{ transition: `stroke-dashoffset 250ms linear` }}
        />
      </svg>
      <span className="tabular text-[9px]">{seconds}</span>
    </span>
  )
}
