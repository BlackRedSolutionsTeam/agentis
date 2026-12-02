import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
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
  portal?: boolean
}

const GAP = 8
const EDGE = 8

interface Placement {
  top: number
  left: number
  side: 'top' | 'bottom'
}

function place(
  anchor: DOMRect,
  panel: { width: number; height: number },
  align: 'start' | 'end',
  side: 'top' | 'bottom',
): Placement {
  const maxLeft = window.innerWidth - panel.width - EDGE
  const wanted = align === 'end' ? anchor.right - panel.width : anchor.left
  const left = Math.max(EDGE, Math.min(wanted, maxLeft))
  const below = anchor.bottom + GAP
  const above = anchor.top - GAP - panel.height
  const fitsBelow = below + panel.height <= window.innerHeight - EDGE
  const fitsAbove = above >= EDGE
  const finalSide =
    side === 'bottom'
      ? fitsBelow || !fitsAbove
        ? 'bottom'
        : 'top'
      : fitsAbove || !fitsBelow
        ? 'top'
        : 'bottom'
  const top =
    finalSide === 'bottom'
      ? Math.min(below, Math.max(EDGE, window.innerHeight - EDGE - panel.height))
      : Math.max(EDGE, above)
  return { top, left, side: finalSide }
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
  portal = false,
}: PopoverProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const reduced = useEffectsLevel() === 'reduced'
  const [placement, setPlacement] = useState<Placement | null>(null)
  useLayer(open, () => {
    onOpenChange(false)
  })

  useEffect(() => {
    if (!open) return undefined
    function onPointerDown(event: PointerEvent): void {
      if (!(event.target instanceof Node)) return
      if (rootRef.current?.contains(event.target) === true) return
      if (panelRef.current?.contains(event.target) === true) return
      onOpenChange(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [open, onOpenChange])

  useLayoutEffect(() => {
    if (!portal || !open) return undefined
    function update(): void {
      const anchor = rootRef.current?.getBoundingClientRect()
      const panel = panelRef.current
      if (anchor === undefined || panel === null) return
      setPlacement(
        place(anchor, { width: panel.offsetWidth, height: panel.offsetHeight }, align, side),
      )
    }
    update()
    const observer = new ResizeObserver(update)
    if (panelRef.current !== null) observer.observe(panelRef.current)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [portal, open, align, side])

  const shownSide = portal ? (placement?.side ?? side) : side
  const panel = (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={panelRef}
          role="dialog"
          aria-label={panelLabel}
          variants={reduced ? variants.reducedFade : variants.popIn}
          initial="hidden"
          animate="visible"
          exit="exit"
          style={{
            transformOrigin: `${shownSide === 'top' ? 'bottom' : 'top'} ${align === 'end' ? 'right' : 'left'}`,
            ...(portal
              ? {
                  top: placement?.top ?? 0,
                  left: placement?.left ?? 0,
                  visibility: placement === null ? 'hidden' : 'visible',
                }
              : {}),
          }}
          className={cn(
            'bg-surface-2 shadow-float min-w-56 rounded-xl p-1.5',
            portal
              ? 'fixed z-[45] max-w-[calc(100vw-16px)]'
              : cn(
                  'absolute z-40',
                  side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
                  align === 'end' ? 'right-0' : 'left-0',
                ),
            className,
          )}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )

  return (
    <div ref={rootRef} className="relative inline-flex">
      {trigger}
      {portal ? createPortal(panel, document.body) : panel}
    </div>
  )
}
