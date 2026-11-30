import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useEffectsLevel, variants } from '@/shared/motion'
import { cn } from './cn'
import { useLayer } from './layerStore'
import { useMediaQuery } from './useMediaQuery'

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  className?: string
  hideTitle?: boolean
  dismissible?: boolean
  sheetOnMobile?: boolean
}

export function Modal({
  open,
  onClose,
  title,
  children,
  className,
  hideTitle = false,
  dismissible = true,
  sheetOnMobile = false,
}: ModalProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const reduced = useEffectsLevel() === 'reduced'
  const narrow = useMediaQuery('(max-width: 639px)')
  const sheet = sheetOnMobile && narrow
  useLayer(open, () => {
    if (dismissible) onClose()
  })

  useEffect(() => {
    if (!open) return undefined
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = dialogRef.current
    const first = dialog?.querySelector<HTMLElement>('[data-autofocus]') ?? dialog
    first?.focus()
    return () => {
      previous?.focus()
    }
  }, [open])

  function trapTab(event: React.KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== 'Tab') return
    const dialog = dialogRef.current
    if (dialog === null) return
    const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)]
    const first = items[0]
    const last = items.at(-1)
    if (first === undefined || last === undefined) {
      event.preventDefault()
      return
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const dialogVariants = reduced
    ? variants.reducedFade
    : sheet
      ? variants.sheetFromBottom
      : variants.modal
  const backdropVariants = reduced ? variants.reducedFade : variants.backdrop

  return (
    <AnimatePresence>
      {open && (
        <div
          className={cn(
            'fixed inset-0 z-50 flex justify-center',
            sheet ? 'items-end' : 'items-center p-6',
          )}
        >
          <motion.div
            variants={backdropVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="absolute inset-0 bg-void/85"
            onClick={dismissible ? onClose : undefined}
            aria-hidden="true"
          />
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            variants={dialogVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onKeyDown={trapTab}
            className={cn(
              'bg-surface-1 shadow-float relative flex max-h-full w-full max-w-lg flex-col outline-none',
              sheet ? 'rounded-t-xl pb-[env(safe-area-inset-bottom)]' : 'rounded-xl',
              className,
            )}
          >
            <h2
              id={titleId}
              className={cn(
                'font-display px-6 pt-5 text-[20px] font-semibold tracking-tight',
                hideTitle && 'sr-only',
              )}
            >
              {title}
            </h2>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
