import { AnimatePresence, motion } from 'motion/react'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useEffectsLevel, variants } from '@/shared/motion'
import { cn } from './cn'
import { useToastStore, type ToastItem, type ToastKind } from './toastStore'

const ICON: Record<ToastKind, typeof Info> = {
  info: Info,
  success: CircleCheck,
  error: CircleAlert,
}

const TONE: Record<ToastKind, string> = {
  info: 'text-info',
  success: 'text-ok',
  error: 'text-err',
}

export type ToastPlacement = 'canvas' | 'app'

const PLACEMENT: Record<ToastPlacement, string> = {
  canvas: 'bottom-24',
  app: 'bottom-[calc(var(--bottom-nav-h)+16px+env(safe-area-inset-bottom))] md:bottom-6',
}

interface ToastCardProps {
  item: ToastItem
  reduced: boolean
  onDismiss: (id: number) => void
}

function ToastCard({ item, reduced, onDismiss }: ToastCardProps) {
  const Icon = ICON[item.kind]
  const [paused, setPaused] = useState(false)
  const remaining = useRef(item.durationMs ?? 0)
  const startedAt = useRef(0)

  useEffect(() => {
    if (item.durationMs === null || paused) return undefined
    startedAt.current = Date.now()
    const timer = setTimeout(() => {
      onDismiss(item.id)
    }, remaining.current)
    return () => {
      clearTimeout(timer)
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current))
    }
  }, [item.durationMs, item.id, onDismiss, paused])

  return (
    <motion.div
      layout
      variants={reduced ? variants.reducedFade : variants.toast}
      initial="hidden"
      animate="visible"
      exit="exit"
      onMouseEnter={() => {
        setPaused(true)
      }}
      onMouseLeave={() => {
        setPaused(false)
      }}
      onFocusCapture={() => {
        setPaused(true)
      }}
      onBlurCapture={() => {
        setPaused(false)
      }}
      className="bg-surface-3 shadow-float pointer-events-auto relative flex max-w-[calc(100vw-32px)] items-center gap-3 overflow-hidden rounded-lg py-2 pr-2 pl-3 text-[13px]"
    >
      <Icon size={16} className={cn('shrink-0', TONE[item.kind])} aria-hidden="true" />
      <span>{item.message}</span>
      {item.action !== null && (
        <button
          type="button"
          onClick={() => {
            item.action?.run()
            onDismiss(item.id)
          }}
          className="text-agent hover:bg-surface-2 rounded-md px-2 py-1 text-[13px] font-semibold transition-colors duration-(--dur-fast) pointer-coarse:min-h-11"
        >
          {item.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="Fechar aviso"
        onClick={() => {
          onDismiss(item.id)
        }}
        className="text-text-3 hover:text-text grid size-6 place-items-center rounded-md transition-colors duration-(--dur-fast) pointer-coarse:size-11"
      >
        <X size={14} aria-hidden="true" />
      </button>
      {item.action !== null && item.durationMs !== null && (
        <span
          aria-hidden="true"
          className="bg-agent/70 undo-bar absolute inset-x-0 bottom-0 h-0.5"
          style={{
            animationDuration: `${item.durationMs}ms`,
            animationPlayState: paused ? 'paused' : 'running',
          }}
        />
      )}
    </motion.div>
  )
}

interface ToasterProps {
  placement?: ToastPlacement
}

export function Toaster({ placement = 'canvas' }: ToasterProps) {
  const toasts = useToastStore((state) => state.toasts)
  const announcement = useToastStore((state) => state.announcement)
  const dismiss = useToastStore((state) => state.dismiss)
  const reduced = useEffectsLevel() === 'reduced'

  return (
    <>
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <div
        className={cn(
          'pointer-events-none fixed left-1/2 z-60 flex -translate-x-1/2 flex-col items-center gap-2',
          PLACEMENT[placement],
        )}
      >
        <AnimatePresence initial={false} mode="popLayout">
          {toasts.map((item) => (
            <ToastCard key={item.id} item={item} reduced={reduced} onDismiss={dismiss} />
          ))}
        </AnimatePresence>
      </div>
    </>
  )
}
