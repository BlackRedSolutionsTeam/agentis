import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DURATION, EASE } from '@/shared/motion'
import { cn } from './cn'

interface TooltipProps {
  label: string
  shortcut?: string
  side?: 'top' | 'bottom'
  suppressed?: boolean
  children: ReactNode
}

const SHOW_DELAY_MS = 400

export function Tooltip({
  label,
  shortcut,
  side = 'bottom',
  suppressed = false,
  children,
}: TooltipProps) {
  const [open, setOpen] = useState(false)
  if (suppressed && open) setOpen(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function clear(): void {
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = null
  }

  function schedule(): void {
    clear()
    timer.current = setTimeout(() => {
      setOpen(true)
    }, SHOW_DELAY_MS)
  }

  function hide(): void {
    clear()
    setOpen(false)
  }

  useEffect(() => clear, [])

  return (
    <span
      className="relative inline-flex"
      onPointerEnter={schedule}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(event) => {
        if (event.target.matches(':focus-visible')) schedule()
      }}
      onBlur={hide}
    >
      {children}
      <AnimatePresence>
        {open && !suppressed && (
          <motion.span
            role="tooltip"
            initial={{ opacity: 0, y: side === 'top' ? 4 : -4 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: { duration: DURATION.fast, ease: EASE.standard },
            }}
            exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
            className={cn(
              'bg-surface-3 text-text border-border pointer-events-none absolute left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-md border px-2 py-1 text-xs whitespace-nowrap',
              side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
            )}
          >
            {label}
            {shortcut !== undefined && (
              <kbd className="text-text-3 font-mono text-[11px]">{shortcut}</kbd>
            )}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  )
}
