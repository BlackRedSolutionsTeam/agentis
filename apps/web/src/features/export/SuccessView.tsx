import { motion } from 'motion/react'
import { Button } from '@/shared/ui/Button'
import { DURATION, EASE, useEffectsLevel } from '@/shared/motion'

interface SuccessViewProps {
  title: string
  detail: string
  location: string
  onClose: () => void
}

const RINGS = [
  { color: 'var(--color-agent)', delay: 0 },
  { color: 'var(--color-skill)', delay: 0.12 },
] as const

export function SuccessView({ title, detail, location, onClose }: SuccessViewProps) {
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
      <div className="relative flex size-20 items-center justify-center">
        {!reduced &&
          RINGS.map((ring) => (
            <motion.span
              key={ring.color}
              aria-hidden="true"
              initial={{ scale: 1, opacity: 0.5 }}
              animate={{ scale: 2.2, opacity: 0 }}
              transition={{ duration: 0.6, delay: ring.delay, ease: EASE.standard }}
              style={{ borderColor: ring.color }}
              className="absolute inset-0 rounded-full border-2"
            />
          ))}
        <svg viewBox="0 0 80 80" className="relative size-20" fill="none" aria-hidden="true">
          <motion.circle
            cx="40"
            cy="40"
            r="34"
            stroke="var(--color-ok)"
            strokeWidth="3"
            initial={{ pathLength: reduced ? 1 : 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.4, ease: EASE.standard }}
          />
          <motion.path
            d="M26 41l10 10 18-21"
            stroke="var(--color-ok)"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: reduced ? 1 : 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.4, delay: reduced ? 0 : 0.15, ease: EASE.standard }}
          />
        </svg>
      </div>
      <motion.div
        initial={{ opacity: 0, y: reduced ? 0 : 6 }}
        animate={{
          opacity: 1,
          y: 0,
          transition: { duration: DURATION.base, delay: reduced ? 0 : 0.2, ease: EASE.standard },
        }}
        className="flex flex-col items-center gap-1"
      >
        <h3 className="font-display text-[20px] font-semibold">{title}</h3>
        <p className="text-text-2 text-[13px]">{detail}</p>
        <p className="text-text-3 mt-1 max-w-full font-mono text-xs break-all">{location}</p>
        <Button variant="primary" className="mt-4" autoFocus onClick={onClose}>
          Fechar
        </Button>
      </motion.div>
    </div>
  )
}
