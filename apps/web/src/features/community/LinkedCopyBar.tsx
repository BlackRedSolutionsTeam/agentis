import { motion } from 'motion/react'
import { Snowflake, Unlink, Users } from 'lucide-react'
import { useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { confirm } from '@/shared/ui/confirmStore'
import { Spinner } from '@/shared/ui/Spinner'
import { toast } from '@/shared/ui/toastStore'
import { linkedCopyText } from './communityParams'
import { useDetach } from './useCommunity'

interface LinkedCopyBarProps {
  workflowId: string
  following: boolean
  onDetached: () => void
}

export function LinkedCopyBar({ workflowId, following, onDetached }: LinkedCopyBarProps) {
  const reduced = useEffectsLevel() === 'reduced'
  const detach = useDetach()
  const Icon = following ? Users : Snowflake

  async function run(): Promise<void> {
    const answer = await confirm({
      title: 'Desvincular esta cópia?',
      message:
        'Ela vira um workflow comum, que você pode editar, e deixa de receber as atualizações do autor.',
      details:
        'Não dá para vincular de novo. Para voltar a acompanhar o autor, importe outra cópia.',
      confirmLabel: 'Desvincular',
      tone: 'neutral',
    })
    if (answer !== 'confirm') return
    try {
      await detach.mutateAsync(workflowId)
    } catch {
      return
    }
    toast('Cópia desvinculada. Agora você pode editar.', { kind: 'success' })
    onDetached()
  }

  return (
    <motion.div
      role="region"
      aria-label="Cópia da comunidade"
      variants={reduced ? variants.reducedFade : variants.toast}
      initial="hidden"
      animate="visible"
      exit="exit"
      className="bg-surface-2 border-border-strong shadow-float absolute bottom-5 left-1/2 z-30 flex w-[min(560px,calc(100vw-24px))] -translate-x-1/2 flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border px-4 py-2.5 text-[13px]"
    >
      <Icon
        size={16}
        className={following ? 'text-skill shrink-0' : 'text-text-3 shrink-0'}
        aria-hidden="true"
      />
      <p className="min-w-0 flex-1 basis-56">{linkedCopyText(following)}</p>
      <Button
        variant="primary"
        disabled={detach.isPending}
        onClick={() => void run()}
        className="h-9 pointer-coarse:h-11"
      >
        {detach.isPending ? <Spinner size={14} /> : <Unlink size={14} aria-hidden="true" />}
        Desvincular para editar
      </Button>
    </motion.div>
  )
}
