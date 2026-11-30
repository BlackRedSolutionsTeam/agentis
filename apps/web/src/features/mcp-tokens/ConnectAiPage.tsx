import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence } from 'motion/react'
import { useState } from 'react'
import { errorMessage } from '@/shared/api/http'
import { mcpTokensApi, type NewTokenInput } from '@/shared/api/mcpTokensApi'
import { queryKeys } from '@/shared/api/queryKeys'
import type { McpToken, McpTokenCreated } from '@/shared/api/contract'
import { confirm } from '@/shared/ui/confirmStore'
import { ErrorBlock } from '@/shared/ui/ErrorBlock'
import { Skeleton } from '@/shared/ui/Skeleton'
import { toast } from '@/shared/ui/toastStore'
import { ClientTabs } from './ClientTabs'
import { TokenCreateForm } from './TokenCreateForm'
import { TokenList } from './TokenList'
import { TokenReveal } from './TokenReveal'

const POLL_MS = 30_000

function Card({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <section className="bg-surface-1 border-border flex flex-col gap-4 rounded-xl border p-5">
      <header>
        <h2 className="font-display text-base font-semibold">{title}</h2>
        {description !== undefined && (
          <p className="text-text-2 mt-0.5 text-[13px]">{description}</p>
        )}
      </header>
      {children}
    </section>
  )
}

export function ConnectAiPage() {
  const client = useQueryClient()
  const [created, setCreated] = useState<McpTokenCreated | null>(null)
  const [freshId, setFreshId] = useState<string | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const tokens = useQuery({
    queryKey: queryKeys.mcpTokens,
    queryFn: mcpTokensApi.list,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
  })
  const create = useMutation({
    mutationFn: (input: NewTokenInput) => mcpTokensApi.create(input),
    onSuccess: (result) => {
      setCreateError(null)
      setCreated(result)
      setFreshId(result.item.id)
      setTimeout(() => {
        setFreshId(null)
      }, 1300)
      void client.invalidateQueries({ queryKey: queryKeys.mcpTokens })
    },
    onError: (cause) => {
      setCreateError(errorMessage(cause, 'Não foi possível criar o token.'))
    },
  })
  const revoke = useMutation({
    mutationFn: (id: string) => mcpTokensApi.revoke(id),
    onSuccess: (_data, id) => {
      client.setQueryData<McpToken[]>(queryKeys.mcpTokens, (items) =>
        items?.filter((item) => item.id !== id),
      )
      toast('Token revogado', { kind: 'success' })
    },
    onError: (cause) => {
      toast(errorMessage(cause, 'Não foi possível revogar.'), { kind: 'error' })
    },
  })

  async function askRevoke(token: McpToken): Promise<void> {
    const answer = await confirm({
      title: `Revogar «${token.name}»?`,
      message: 'Quem usar este token perde o acesso na hora.',
      confirmLabel: 'Revogar',
    })
    if (answer === 'confirm') revoke.mutate(token.id)
  }

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h2 className="font-display text-xl font-semibold tracking-tight">Conectar IA</h2>
        <p className="text-text-2 mt-0.5 text-[13px]">
          Deixe o Claude Code, Cursor, Codex ou Claude Desktop montar seus workflows.
        </p>
      </header>
      <Card title={created === null ? 'Novo token' : 'Token criado'}>
        <AnimatePresence mode="wait" initial={false}>
          {created === null ? (
            <TokenCreateForm
              key="form"
              busy={create.isPending}
              error={createError}
              onCreate={(input) => {
                create.mutate(input)
              }}
            />
          ) : (
            <TokenReveal
              key="reveal"
              token={created.token}
              name={created.item.name}
              onDone={() => {
                setCreated(null)
              }}
            />
          )}
        </AnimatePresence>
      </Card>
      <Card
        title="Conectar"
        description="Copie o trecho do seu cliente. O token entra no lugar de <SEU_TOKEN>."
      >
        <ClientTabs token={created?.token ?? null} />
      </Card>
      <Card title="Seus tokens">
        {tokens.isPending ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        ) : tokens.isError ? (
          <ErrorBlock
            message={errorMessage(tokens.error, 'Não foi possível carregar os tokens.')}
            retrying={tokens.isFetching}
            onRetry={() => {
              void tokens.refetch()
            }}
          />
        ) : tokens.data.length === 0 ? (
          <p className="text-text-3 text-[13px]">Nenhum token ainda. Crie o primeiro acima.</p>
        ) : (
          <TokenList
            tokens={tokens.data}
            freshId={freshId}
            revokingId={revoke.isPending ? (revoke.variables ?? null) : null}
            onRevoke={(token) => void askRevoke(token)}
          />
        )}
      </Card>
    </div>
  )
}
