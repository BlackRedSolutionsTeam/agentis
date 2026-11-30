import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useEffectsLevel, variants } from '@/shared/motion'
import { cn } from './cn'
import { useLayer } from './layerStore'

interface PopoverProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: ReactNode
  children: ReactNode
  align?: 'start' | 'end'
  side?: 'top' | 'bottom'
  className?: string
  panelLabel: string
}

export function Popover({
  open,
  onOpenChange,
  trigger,
  children,
  align = 'start',
  side = 'bottom',
  className,
  panelLabel,
}: PopoverProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const reduced = useEffectsLevel() === 'reduced'
  useLayer(open, () => {
    onOpenChange(false)
  })

  useEffect(() => {
    if (!open) return undefined
    function onPointerDown(event: PointerEvent): void {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return
      onOpenChange(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open, onOpenChange])

  return (
    <div ref={rootRef} className="relative inline-flex">
      {trigger}
      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label={panelLabel}
            variants={reduced ? variants.reducedFade : variants.popIn}
            initial="hidden"
            animate="visible"
            exit="exit"
            style={{
              transformOrigin: `${side === 'top' ? 'bottom' : 'top'} ${align === 'end' ? 'right' : 'left'}`,
            }}
            className={cn(
              'bg-surface-2 shadow-float absolute z-40 min-w-56 rounded-xl p-1.5',
              side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
              align === 'end' ? 'right-0' : 'left-0',
              className,
            )}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
