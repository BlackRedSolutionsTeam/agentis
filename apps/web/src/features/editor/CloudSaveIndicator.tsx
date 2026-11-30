import { AnimatePresence, motion } from 'motion/react'
import { CloudAlert, CloudCheck, CloudOff, CloudUpload, TriangleAlert } from 'lucide-react'
import type { AutosaveSnapshot } from '@/features/workspace'
import { DURATION, EASE } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { useNow } from '@/shared/ui/useNow'
import { cloudStateOf, savedAgo, type CloudState } from './saveLabel'

interface CloudSaveIndicatorProps {
  snapshot: AutosaveSnapshot
  onRetry: () => void
  onResolve: () => void
}

const TICK_MS = 30_000

const TONE: Record<CloudState, string> = {
  saving: 'text-text-2',
  saved: 'text-text-2',
  error: 'text-err',
  offline: 'text-warn',
  conflict: 'text-warn',
}

export function CloudSaveIndicator({ snapshot, onRetry, onResolve }: CloudSaveIndicatorProps) {
  const state = cloudStateOf(snapshot)
  const now = useNow(TICK_MS)
  const actionable = state === 'error' || state === 'conflict'

  function label(): string {
    switch (state) {
      case 'saving':
        return 'Salvando…'
      case 'error':
        return 'Não salvou'
      case 'offline':
        return 'Sem conexão. Tentando de novo…'
      case 'conflict':
        return 'Alterado em outro lugar'
      default:
        return savedAgo(snapshot.savedAt, now)
    }
  }

  return (
    <div
      role={state === 'error' || state === 'conflict' ? 'alert' : 'status'}
      className={cn('flex h-8 shrink-0 items-center gap-1 text-xs font-medium', TONE[state])}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={state}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: DURATION.fast, ease: EASE.standard } }}
          exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
          className={cn('flex items-center gap-2 px-1.5', state === 'error' && 'shake')}
        >
          {state === 'saving' && (
            <>
              <CloudUpload size={15} aria-hidden="true" />
              <span className="save-dot bg-warn size-1.5 rounded-full" aria-hidden="true" />
            </>
          )}
          {state === 'saved' && <CloudCheck size={15} className="text-ok" aria-hidden="true" />}
          {state === 'error' && <CloudAlert size={15} aria-hidden="true" />}
          {state === 'offline' && <CloudOff size={15} className="ai-dot" aria-hidden="true" />}
          {state === 'conflict' && <TriangleAlert size={15} aria-hidden="true" />}
          <span className="hidden whitespace-nowrap sm:inline">{label()}</span>
          <span className="sr-only sm:hidden">{label()}</span>
        </motion.span>
      </AnimatePresence>
      {actionable && (
        <button
          type="button"
          onClick={state === 'error' ? onRetry : onResolve}
          className="hover:bg-surface-3 text-text rounded-md px-2 py-1 text-xs font-semibold transition-colors duration-(--dur-fast) ease-(--ease)"
        >
          {state === 'error' ? 'Tentar de novo' : 'Resolver'}
        </button>
      )}
    </div>
  )
}
