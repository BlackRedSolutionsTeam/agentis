import { CornerDownRight, Network, RefreshCw } from 'lucide-react'
import { analyzeDelegations, descendantsOf, type Workspace } from '@agentis/core'
import { createConnected, toggleDelegation } from '@/features/canvas'
import { Button } from '@/shared/ui/Button'
import { FieldShell } from '@/shared/ui/Field'
import { LinkPicker, type LinkOption } from '@/shared/ui/LinkPicker'
import { DelegationSteps } from './DelegationSteps'

interface DelegationPanelProps {
  workspace: Workspace
  agentId: string
  onFocusNode: (id: string) => void
  focusSeq?: number
}

export function DelegationPanel({
  workspace,
  agentId,
  onFocusNode,
  focusSeq = 0,
}: DelegationPanelProps) {
  const analysis = analyzeDelegations(workspace)
  const others = workspace.agents.filter((agent) => agent.id !== agentId)
  const delegates = analysis.delegates.get(agentId) ?? []
  const callers = analysis.callers.get(agentId) ?? []
  const below = new Set(descendantsOf(analysis, agentId))
  const cycle = analysis.cycles.find((members) => members.includes(agentId))
  const nameOf = (id: string): string =>
    workspace.agents.find((agent) => agent.id === id)?.name ?? ''

  const delegateOptions: LinkOption[] = others.map((agent) => ({
    id: agent.id,
    label: agent.name,
    hint: agent.slug,
    ...(descendantsOf(analysis, agent.id).includes(agentId) ? { warn: 'Cria ciclo' } : {}),
  }))
  const callerOptions: LinkOption[] = others.map((agent) => ({
    id: agent.id,
    label: agent.name,
    hint: agent.slug,
    ...(below.has(agent.id) ? { warn: 'Cria ciclo' } : {}),
  }))

  return (
    <>
      {cycle !== undefined && (
        <p
          role="status"
          className="border-warn/40 bg-warn/8 text-warn flex items-start gap-2 rounded-md border px-3 py-2 text-xs"
        >
          <RefreshCw size={14} className="mt-px shrink-0" aria-hidden="true" />
          <span>
            Faz parte de um ciclo: {[...cycle, cycle[0] ?? ''].map(nameOf).join(' → ')}. Escreva nas
            instruções quando parar.
          </span>
        </p>
      )}
      <FieldShell label={`Delega para (${delegates.length})`} htmlFor="agent-delegate-picker">
        <LinkPicker
          options={delegateOptions}
          linkedIds={delegates}
          onToggle={(toId) => {
            toggleDelegation(agentId, toId)
          }}
          onFocusItem={onFocusNode}
          placeholder="Delegar para…"
          inputLabel="Delegar para agente"
          emptyTitle="Sem delegação ainda"
          emptyIcon={<CornerDownRight size={16} aria-hidden="true" />}
          focusSeq={focusSeq}
          chipTone="agent"
          noOptionsLabel="Crie outro agente para poder delegar trabalho a ele."
          action={
            <Button
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => {
                createConnected('subagent', agentId)
              }}
            >
              <CornerDownRight size={13} aria-hidden="true" />
              Novo sub-agente
            </Button>
          }
        />
      </FieldShell>
      <DelegationSteps workspace={workspace} analysis={analysis} agentId={agentId} />
      <FieldShell label={`Acionado por (${callers.length})`} htmlFor="agent-caller-picker">
        <LinkPicker
          options={callerOptions}
          linkedIds={callers}
          onToggle={(fromId) => {
            toggleDelegation(fromId, agentId)
          }}
          onFocusItem={onFocusNode}
          placeholder="Acionado por…"
          inputLabel="Acionado por agente"
          emptyTitle="Nenhum agente aciona este"
          emptyIcon={<Network size={16} aria-hidden="true" />}
          chipTone="agent"
          noOptionsLabel="Crie outro agente para poder ligá-lo a este."
        />
      </FieldShell>
    </>
  )
}
