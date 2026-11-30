import { AnimatePresence, motion } from 'motion/react'
import { Eye, PencilLine, TriangleAlert } from 'lucide-react'
import type { McpToken } from '@/shared/api/contract'
import { useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { useNow } from '@/shared/ui/useNow'
import { expiryInfo, lastUsedInfo, maskedPrefix } from './tokenStatus'

interface TokenListProps {
  tokens: readonly McpToken[]
  freshId: string | null
  revokingId: string | null
  onRevoke: (token: McpToken) => void
}

export function TokenList({ tokens, freshId, revokingId, onRevoke }: TokenListProps) {
  const reduced = useEffectsLevel() === 'reduced'
  const now = useNow(30_000)

  return (
    <ul className="flex flex-col gap-2">
      <AnimatePresence initial={false}>
        {tokens.map((token) => {
          const expiry = expiryInfo(token.expiresAt, now)
          const used = lastUsedInfo(token, now)
          const ScopeIcon = token.scope === 'write' ? PencilLine : Eye
          return (
            <motion.li
              key={token.id}
              layout
              variants={reduced ? variants.reducedFade : variants.rowItem}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="overflow-hidden"
            >
              <div
                className={cn(
                  'bg-surface-2 border-border flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border p-3',
                  freshId === token.id && 'fresh-ring',
                )}
              >
                <div className="min-w-0 flex-1 basis-44">
                  <p className="truncate text-sm font-semibold">{token.name}</p>
                  <p className="text-text-3 font-mono text-[11px]">{maskedPrefix(token.prefix)}</p>
                </div>
                <span
                  className={cn(
                    'flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px]',
                    token.scope === 'write' ? 'bg-agent/15 text-agent' : 'bg-surface-3 text-text-2',
                  )}
                >
                  <ScopeIcon size={11} aria-hidden="true" />
                  {token.scope === 'write' ? 'Leitura e escrita' : 'Só leitura'}
                </span>
                <span
                  className={cn(
                    'flex items-center gap-1 text-xs',
                    expiry.tone === 'ok' && 'text-text-2',
                    expiry.tone === 'soon' && 'text-warn',
                    expiry.tone === 'expired' && 'text-err',
                  )}
                >
                  {expiry.tone !== 'ok' && <TriangleAlert size={12} aria-hidden="true" />}
                  {expiry.label}
                </span>
                <span
                  className={cn(
                    'flex items-center gap-1.5 text-xs',
                    used.label === 'Nunca usado' ? 'text-text-3' : 'text-text-2',
                  )}
                >
                  {used.recent && (
                    <span className="save-dot bg-ok size-1.5 rounded-full" aria-hidden="true" />
                  )}
                  {used.label}
                  {token.lastUsedClient !== null && (
                    <span className="text-text-3">· {token.lastUsedClient}</span>
                  )}
                </span>
                <Button
                  variant="ghost"
                  disabled={revokingId === token.id}
                  onClick={() => {
                    onRevoke(token)
                  }}
                  className="text-err hover:text-err h-9 pointer-coarse:h-11"
                >
                  Revogar
                </Button>
              </div>
            </motion.li>
          )
        })}
      </AnimatePresence>
    </ul>
  )
}
