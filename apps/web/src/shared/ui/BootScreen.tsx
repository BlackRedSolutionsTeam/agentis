import { motion } from 'motion/react'
import { Button } from './Button'
import { DURATION, EASE } from '@/shared/motion'
import { Logo } from './Logo'

interface BootScreenProps {
  error?: string | null
  message?: string
  onRetry?: () => void
  onBack?: () => void
  title?: string
}

export function BootScreen({
  error = null,
  message = 'Abrindo o Agentis…',
  onRetry,
  onBack,
  title = 'Não foi possível abrir o Agentis',
}: BootScreenProps) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: DURATION.slow, ease: EASE.standard } }}
      exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
      className="bg-void flex h-full flex-col items-center justify-center gap-4 px-4"
    >
      {error === null ? (
        <>
          <span className="boot-pulse">
            <Logo size={40} />
          </span>
          <p className="text-text-3 text-xs" role="status">
            {message}
          </p>
        </>
      ) : (
        <div role="alert" className="flex max-w-sm flex-col items-center gap-3 text-center">
          <Logo size={40} />
          <h1 className="font-display text-xl font-semibold">{title}</h1>
          <p className="text-text-2 text-[13px]">{error}</p>
          <div className="flex gap-2">
            {onBack !== undefined && (
              <Button variant="ghost" onClick={onBack}>
                Voltar ao painel
              </Button>
            )}
            {onRetry !== undefined && (
              <Button variant="primary" onClick={onRetry}>
                Tentar de novo
              </Button>
            )}
          </div>
        </div>
      )}
    </motion.div>
  )
}
