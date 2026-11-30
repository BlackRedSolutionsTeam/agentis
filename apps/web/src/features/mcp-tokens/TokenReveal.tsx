import { motion } from 'motion/react'
import { Eye, EyeOff, KeyRound } from 'lucide-react'
import { useState } from 'react'
import { useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { confirm } from '@/shared/ui/confirmStore'
import { CopyButton } from '@/shared/ui/CopyButton'
import { toast } from '@/shared/ui/toastStore'

interface TokenRevealProps {
  token: string
  name: string
  onDone: () => void
}

export function TokenReveal({ token, name, onDone }: TokenRevealProps) {
  const reduced = useEffectsLevel() === 'reduced'
  const [shown, setShown] = useState(false)
  const [copied, setCopied] = useState(false)

  async function finish(): Promise<void> {
    if (!copied) {
      const answer = await confirm({
        title: 'Você ainda não copiou o token',
        message: 'Ele não será mostrado de novo. Fechar mesmo assim?',
        confirmLabel: 'Fechar mesmo assim',
      })
      if (answer !== 'confirm') return
    }
    onDone()
  }

  return (
    <motion.div
      variants={reduced ? variants.reducedFade : variants.revealToken}
      initial="hidden"
      animate="visible"
      exit="exit"
      className="flex flex-col gap-4"
    >
      <div>
        <h3 className="font-display flex items-center gap-2 text-base font-semibold">
          <KeyRound size={16} className="text-agent" aria-hidden="true" />
          Copie seu token agora
        </h3>
        <p className="text-text-2 mt-0.5 text-[13px]">
          Ele não será mostrado de novo. Token «{name}».
        </p>
      </div>
      <div
        className="rounded-lg p-px"
        style={{ background: 'linear-gradient(90deg, var(--color-agent), var(--color-skill))' }}
      >
        <div className="bg-surface-1 flex items-center gap-2 rounded-[7px] p-3">
          <code
            data-autofocus
            tabIndex={0}
            aria-label={shown ? 'Token' : 'Token oculto'}
            className="min-w-0 flex-1 overflow-x-auto font-mono text-[13px] whitespace-nowrap"
          >
            {shown ? token : '•'.repeat(Math.min(token.length, 40))}
          </code>
          <button
            type="button"
            aria-pressed={shown}
            aria-label={shown ? 'Ocultar token' : 'Mostrar token'}
            onClick={() => {
              setShown((value) => !value)
            }}
            className="text-text-3 hover:text-text grid size-9 shrink-0 place-items-center rounded-md pointer-coarse:size-11"
          >
            {shown ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
          </button>
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <CopyButton
          getText={() => token}
          variant="accent"
          className="h-10 pointer-coarse:h-11"
          onCopied={() => {
            setCopied(true)
          }}
          onFailed={() => {
            setShown(true)
            toast('Selecione e copie o token.', { kind: 'info' })
          }}
        />
        <Button
          variant="primary"
          onClick={() => void finish()}
          className="h-10 pointer-coarse:h-11"
        >
          Já copiei
        </Button>
      </div>
    </motion.div>
  )
}
