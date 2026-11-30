import { AnimatePresence, motion } from 'motion/react'
import { Sparkles } from 'lucide-react'
import { DURATION, EASE, SPRING } from '@/shared/motion'
import type { AiPresence } from './remoteSync'

interface AiPresenceChipProps {
  presence: AiPresence
  changes: number
}

export function AiPresenceChip({ presence, changes }: AiPresenceChipProps) {
  return (
    <AnimatePresence initial={false}>
      {presence !== 'hidden' && (
        <motion.div
          layout
          initial={{ opacity: 0 }}
          animate={{
            opacity: 1,
            transition: { duration: DURATION.base, ease: EASE.standard },
          }}
          exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
          transition={SPRING.soft}
          title="Um cliente de IA acessou este workflow"
          className="bg-surface-2 border-border text-text-2 flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium whitespace-nowrap"
        >
          <span
            aria-hidden="true"
            className={
              presence === 'editing' ? 'ai-dot size-1.5 rounded-full' : 'size-1.5 rounded-full'
            }
            style={{ background: 'var(--color-delegate)' }}
          />
          <Sparkles size={12} aria-hidden="true" />
          <span aria-live="polite">
            {presence === 'editing' ? (
              <>
                IA editando
                {changes > 0 && (
                  <>
                    {' · '}
                    <motion.span
                      key={changes}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0, transition: SPRING.snappy }}
                      className="tabular inline-block"
                    >
                      {changes}
                    </motion.span>
                    {changes === 1 ? ' alteração' : ' alterações'}
                  </>
                )}
              </>
            ) : (
              'IA conectada'
            )}
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
