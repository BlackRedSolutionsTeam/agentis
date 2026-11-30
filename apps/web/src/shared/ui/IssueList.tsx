import { AnimatePresence, motion } from 'motion/react'
import { TriangleAlert } from 'lucide-react'
import { DURATION, EASE } from '@/shared/motion'

interface IssueListProps {
  messages: readonly string[]
}

export function IssueList({ messages }: IssueListProps) {
  return (
    <AnimatePresence initial={false}>
      {messages.length > 0 && (
        <motion.div
          key="issues"
          initial={{ opacity: 0, height: 0 }}
          animate={{
            opacity: 1,
            height: 'auto',
            transition: { duration: DURATION.base, ease: EASE.standard },
          }}
          exit={{ opacity: 0, height: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
          className="overflow-hidden"
        >
          <div className="border-warn/30 bg-warn/5 mx-4 mb-3 rounded-md border px-3 py-2">
            <p className="text-warn flex items-center gap-1.5 text-xs font-semibold">
              <TriangleAlert size={13} aria-hidden="true" />
              Falta para exportar
            </p>
            <ul className="text-text-2 mt-1 list-disc space-y-0.5 pl-5 text-xs">
              {messages.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
