import { AnimatePresence, motion } from 'motion/react'
import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { DURATION, EASE } from '@/shared/motion'
import { Button } from './Button'
import { cn } from './cn'

const COPIED_MS = 1600

interface CopyButtonProps {
  getText: () => string
  label?: string
  onCopied?: () => void
  onFailed?: () => void
  variant?: 'primary' | 'secondary' | 'ghost' | 'accent'
  className?: string
}

export function CopyButton({
  getText,
  label = 'Copiar',
  onCopied,
  onFailed,
  variant = 'secondary',
  className,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current)
    },
    [],
  )

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(getText())
    } catch {
      onFailed?.()
      return
    }
    setCopied(true)
    onCopied?.()
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setCopied(false)
    }, COPIED_MS)
  }

  return (
    <Button
      variant={variant}
      onClick={() => {
        void copy()
      }}
      className={cn('min-w-[92px]', className)}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={copied ? 'done' : 'idle'}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: DURATION.fast, ease: EASE.standard } }}
          exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
          className="flex items-center gap-2"
        >
          {copied ? (
            <Check size={14} className="text-ok" aria-hidden="true" />
          ) : (
            <Copy size={14} aria-hidden="true" />
          )}
          {copied ? 'Copiado' : label}
        </motion.span>
      </AnimatePresence>
    </Button>
  )
}
