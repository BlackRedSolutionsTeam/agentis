import { motion, useSpring, useTransform } from 'motion/react'
import { useEffect, useId, useState } from 'react'
import type { LiveAgentStatus, LiveRunStatus } from '@/shared/api/contract'
import { SPRING } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { STATUS_HEX } from './liveLabels'

const TYPE_STEP_MIN_MS = 10
const TYPE_STEP_MAX_MS = 32
const TYPE_TOTAL_MS = 900

interface TypewriterProps {
  text: string
  reduced: boolean
  caret?: boolean
}

export function Typewriter({ text, reduced, caret = true }: TypewriterProps) {
  const [count, setCount] = useState(reduced ? text.length : 0)

  useEffect(() => {
    if (reduced) return
    const step = Math.min(
      TYPE_STEP_MAX_MS,
      Math.max(TYPE_STEP_MIN_MS, TYPE_TOTAL_MS / Math.max(1, text.length)),
    )
    const timer = setInterval(() => {
      setCount((current) => {
        if (current >= text.length) {
          clearInterval(timer)
          return current
        }
        return current + 1
      })
    }, step)
    return () => {
      clearInterval(timer)
    }
  }, [text, reduced])

  const shown = reduced ? text.length : count
  return (
    <>
      <span>{text.slice(0, shown)}</span>
      <span className="sr-only">{text.slice(shown)}</span>
      {caret && !reduced && shown < text.length && (
        <span className="live-caret" aria-hidden="true" />
      )}
    </>
  )
}

export function AnimatedNumber({ value, suffix = '' }: { value: number; suffix?: string }) {
  const spring = useSpring(value, { stiffness: 120, damping: 22 })
  const text = useTransform(spring, (current) => `${Math.round(current)}${suffix}`)
  useEffect(() => {
    spring.set(value)
  }, [spring, value])
  return <motion.span className="tabular">{text}</motion.span>
}

interface ProgressRingProps {
  value: number
  size: number
  stroke: number
  color: string
  track?: string
  className?: string
}

export function ProgressRing({
  value,
  size,
  stroke,
  color,
  track = 'rgb(163 176 201 / 0.12)',
  className,
}: ProgressRingProps) {
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const clamped = Math.min(100, Math.max(0, value))
  const glowId = `ring-glow-${useId().replace(/:/g, '')}`
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      overflow="visible"
      className={cn('-rotate-90 overflow-visible', className)}
      aria-hidden="true"
    >
      <defs>
        <filter
          id={glowId}
          x={-12}
          y={-12}
          width={size + 24}
          height={size + 24}
          filterUnits="userSpaceOnUse"
        >
          <feDropShadow dx={0} dy={0} stdDeviation={3} floodColor={color} />
        </filter>
      </defs>
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={track}
        strokeWidth={stroke}
      />
      <motion.circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={circumference}
        initial={false}
        animate={{ strokeDashoffset: circumference * (1 - clamped / 100) }}
        transition={SPRING.soft}
        filter={`url(#${glowId})`}
      />
    </svg>
  )
}

interface StatusPillProps {
  status: LiveAgentStatus | LiveRunStatus
  label: string
  color?: string
  className?: string
}

export function StatusPill({ status, label, color, className }: StatusPillProps) {
  const hex = color ?? STATUS_HEX[status]
  const busy = status === 'working' || status === 'running'
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold tracking-wide',
        className,
      )}
      style={{ color: hex, borderColor: `${hex}55`, background: `${hex}14` }}
    >
      <span className="relative flex size-1.5">
        {busy && (
          <span
            className="absolute inset-0 animate-ping rounded-full opacity-75"
            style={{ background: hex }}
          />
        )}
        <span className="relative size-1.5 rounded-full" style={{ background: hex }} />
      </span>
      {label}
    </span>
  )
}
