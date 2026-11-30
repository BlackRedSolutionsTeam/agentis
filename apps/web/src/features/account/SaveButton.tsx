import { AnimatePresence, motion } from 'motion/react'
import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { DURATION } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { Spinner } from '@/shared/ui/Spinner'

const SAVED_MS = 1500

interface SaveButtonProps {
  busy: boolean
  dirty: boolean
  label?: string
  busyLabel?: string
  saved: boolean
  variant?: 'primary' | 'danger'
}

export function SaveButton({
  busy,
  dirty,
  saved,
  label = 'Salvar',
  busyLabel = 'Salvando…',
  variant = 'primary',
}: SaveButtonProps) {
  const [showSaved, setShowSaved] = useState(false)
  const previous = useRef(saved)

  useEffect(() => {
    if (saved && !previous.current) {
      setShowSaved(true)
      const timer = setTimeout(() => {
        setShowSaved(false)
      }, SAVED_MS)
      previous.current = saved
      return () => {
        clearTimeout(timer)
      }
    }
    previous.current = saved
    return undefined
  }, [saved])

  const state = busy ? 'busy' : showSaved ? 'saved' : 'idle'

  return (
    <Button
      type="submit"
      variant={variant}
      disabled={busy || (!dirty && !showSaved)}
      className={cn(
        'h-10 min-w-28 pointer-coarse:h-11',
        variant === 'primary' && 'disabled:bg-agent/25 disabled:text-text-2 disabled:opacity-100',
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={state}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: DURATION.fast } }}
          exit={{ opacity: 0, transition: { duration: DURATION.fast } }}
          className="flex items-center gap-2"
        >
          {state === 'busy' && <Spinner size={14} />}
          {state === 'saved' && <Check size={14} aria-hidden="true" />}
          {state === 'busy' ? busyLabel : state === 'saved' ? 'Salvo' : label}
        </motion.span>
      </AnimatePresence>
    </Button>
  )
}
