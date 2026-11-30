import { AnimatePresence, motion } from 'motion/react'
import { Monitor } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { authClient } from '@/features/auth'
import { queryKeys } from '@/shared/api/queryKeys'
import { useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { confirm } from '@/shared/ui/confirmStore'
import { relativeTime } from '@/shared/ui/relativeTime'
import { useNow } from '@/shared/ui/useNow'
import { Skeleton } from '@/shared/ui/Skeleton'
import { toast } from '@/shared/ui/toastStore'
import { Block } from './Block'
import { useSessions } from './accountQueries'
import { describeUserAgent, maskIp } from './sessionInfo'

export function SessionsSection() {
  const sessions = useSessions()
  const current = authClient.useSession().data?.session.token
  const client = useQueryClient()
  const reduced = useEffectsLevel() === 'reduced'
  const [busy, setBusy] = useState<string | null>(null)
  const now = useNow(60_000)

  async function revoke(token: string): Promise<void> {
    setBusy(token)
    const result = await authClient.revokeSession({ token })
    setBusy(null)
    if (result.error !== null) {
      toast('Não foi possível encerrar a sessão.', { kind: 'error' })
      return
    }
    await client.invalidateQueries({ queryKey: queryKeys.sessions })
  }

  async function revokeOthers(): Promise<void> {
    const answer = await confirm({
      title: 'Encerrar as outras sessões?',
      message: 'Os outros dispositivos precisarão entrar de novo.',
      confirmLabel: 'Encerrar todas',
    })
    if (answer !== 'confirm') return
    setBusy('all')
    const result = await authClient.revokeOtherSessions()
    setBusy(null)
    if (result.error !== null) {
      toast('Não foi possível encerrar as sessões.', { kind: 'error' })
      return
    }
    toast('Outras sessões encerradas', { kind: 'success' })
    await client.invalidateQueries({ queryKey: queryKeys.sessions })
  }

  const others = (sessions.data ?? []).filter((item) => item.token !== current)

  return (
    <Block
      title="Sessões"
      description="Dispositivos onde sua conta está aberta."
      footer={
        others.length > 0 && (
          <Button
            variant="ghost"
            disabled={busy !== null}
            onClick={() => void revokeOthers()}
            className="h-10 pointer-coarse:h-11"
          >
            Encerrar todas as outras
          </Button>
        )
      }
    >
      {sessions.isPending ? (
        <Skeleton className="h-20" />
      ) : sessions.isError ? (
        <p role="alert" className="text-err text-[13px]">
          Não foi possível carregar as sessões.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          <AnimatePresence initial={false}>
            {sessions.data.map((item) => (
              <motion.li
                key={item.token}
                layout
                variants={reduced ? variants.reducedFade : variants.rowItem}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="overflow-hidden"
              >
                <div className="bg-surface-2 border-border flex flex-wrap items-center gap-3 rounded-lg border p-3">
                  <Monitor size={18} className="text-text-3" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-[13px] font-semibold">
                      {describeUserAgent(item.userAgent)}
                      {item.token === current && (
                        <span className="bg-agent/15 text-agent rounded-full px-2 py-0.5 text-[11px]">
                          Esta sessão
                        </span>
                      )}
                    </p>
                    <p className="text-text-3 text-xs">
                      {maskIp(item.ipAddress)} · último acesso{' '}
                      {relativeTime(item.updatedAt.toISOString(), now)}
                    </p>
                  </div>
                  {item.token !== current && (
                    <Button
                      variant="ghost"
                      disabled={busy !== null}
                      onClick={() => void revoke(item.token)}
                      className="h-9 pointer-coarse:h-11"
                    >
                      Encerrar
                    </Button>
                  )}
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </Block>
  )
}
