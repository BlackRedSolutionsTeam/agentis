import { motion } from 'motion/react'
import { TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { Spinner } from '@/shared/ui/Spinner'
import type { ConflictState } from './useEditorSession'
import { remoteActorLabel } from './remoteSync'

interface ConflictBarProps {
  conflict: ConflictState
  onResolve: (mode: 'reload' | 'keep') => Promise<void>
  onPreview: () => Promise<string>
  focusToken: number
}

export function ConflictBar({ conflict, onResolve, onPreview, focusToken }: ConflictBarProps) {
  const reduced = useEffectsLevel() === 'reduced'
  const [busy, setBusy] = useState<'reload' | 'keep' | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const keepRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (focusToken > 0) keepRef.current?.focus()
  }, [focusToken])

  async function resolve(mode: 'reload' | 'keep'): Promise<void> {
    setBusy(mode)
    try {
      await onResolve(mode)
    } finally {
      setBusy(null)
    }
  }

  async function showPreview(): Promise<void> {
    setLoadingPreview(true)
    try {
      setPreview(await onPreview())
    } catch {
      setPreview('Não foi possível comparar agora')
    } finally {
      setLoadingPreview(false)
    }
  }

  const actor = remoteActorLabel(conflict.source, conflict.clientName ?? undefined)

  return (
    <motion.div
      role="alert"
      variants={reduced ? variants.reducedFade : variants.bannerDrop}
      initial="hidden"
      animate="visible"
      exit="exit"
      className="bg-surface-3 border-warn/60 absolute inset-x-0 top-12 z-30 flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2.5 text-[13px]"
    >
      <TriangleAlert size={16} className="text-warn shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 basis-64">
        {conflict.reason === 'save'
          ? 'Este workflow foi alterado em outro lugar.'
          : `Este workflow mudou fora daqui, por ${actor}.`}{' '}
        <span className="text-text-2">
          {preview === null
            ? 'Suas edições ainda não foram salvas.'
            : `Mudanças remotas: ${preview}.`}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="ghost"
          className="h-10 pointer-coarse:h-11"
          disabled={loadingPreview || preview !== null}
          onClick={() => {
            void showPreview()
          }}
        >
          {loadingPreview && <Spinner size={14} />}
          Ver o que mudou
        </Button>
        <Button
          variant="secondary"
          className="h-10 pointer-coarse:h-11"
          disabled={busy !== null}
          onClick={() => {
            void resolve('reload')
          }}
        >
          {busy === 'reload' && <Spinner size={14} />}
          Recarregar
        </Button>
        <Button
          ref={keepRef}
          variant="primary"
          className="h-10 pointer-coarse:h-11"
          disabled={busy !== null}
          onClick={() => {
            void resolve('keep')
          }}
        >
          {busy === 'keep' && <Spinner size={14} />}
          Manter as minhas
        </Button>
      </div>
    </motion.div>
  )
}
