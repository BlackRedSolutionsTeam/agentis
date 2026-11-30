import { AnimatePresence, motion } from 'motion/react'
import { FileUp, FileX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { LIMITS } from '@agentis/core'
import { DURATION, EASE, useEffectsLevel } from '@/shared/motion'
import { createBrowserDrop } from '@/shared/platform/dragDrop/browserDrop'
import { hasAcceptedExtension } from '@/shared/platform/dragDrop/FileDropAdapter'
import { toast } from '@/shared/ui/toastStore'

const EXTENSIONS = ['agent']

type DropState = 'idle' | 'valid' | 'invalid'

interface DropOverlayProps {
  onAgentFile: (text: string, byteLength: number) => void
}

function stateFor(names: readonly string[] | null): DropState {
  if (names === null) return 'valid'
  return names.some((name) => hasAcceptedExtension(name, EXTENSIONS)) ? 'valid' : 'invalid'
}

export function DropOverlay({ onAgentFile }: DropOverlayProps) {
  const [state, setState] = useState<DropState>('idle')
  const handler = useRef(onAgentFile)
  const reduced = useEffectsLevel() === 'reduced'

  useEffect(() => {
    handler.current = onAgentFile
  })

  useEffect(() => {
    return createBrowserDrop().subscribe(
      {
        onEnter: (names) => {
          setState(stateFor(names))
        },
        onLeave: () => {
          setState('idle')
        },
        onDrop: (result) => {
          if (result.kind === 'rejected') {
            toast('Só arquivos .agent podem ser importados.', { kind: 'error' })
            return
          }
          handler.current(result.file.text, result.file.byteLength)
        },
        onError: (message) => {
          toast(message, { kind: 'error' })
        },
      },
      { extensions: EXTENSIONS, maxBytes: LIMITS.agentFileBytes },
    )
  }, [])

  const invalid = state === 'invalid'

  return (
    <AnimatePresence>
      {state !== 'idle' && (
        <motion.div
          key="drop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: DURATION.swap, ease: EASE.standard } }}
          exit={{ opacity: 0, transition: { duration: DURATION.swap, ease: EASE.exit } }}
          className="bg-void/85 pointer-events-none fixed inset-0 z-50 p-6"
          role="status"
        >
          <div
            data-invalid={invalid || undefined}
            className="drop-frame flex h-full flex-col items-center justify-center gap-3 rounded-2xl"
          >
            <svg className="drop-frame-outline" aria-hidden="true">
              <rect />
            </svg>
            <motion.span
              animate={reduced ? undefined : { scale: [1, 1.12, 1] }}
              transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
              className={invalid ? 'text-err' : 'text-agent'}
            >
              {invalid ? (
                <FileX size={36} aria-hidden="true" />
              ) : (
                <FileUp size={36} aria-hidden="true" />
              )}
            </motion.span>
            <p className="font-display text-xl font-semibold">
              {invalid ? 'Só arquivos .agent' : 'Solte o arquivo .agent para importar'}
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
