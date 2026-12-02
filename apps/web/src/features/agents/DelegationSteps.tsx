import { LIMITS, delegationStepOf, type DelegationAnalysis, type Workspace } from '@agentis/core'
import { AnimatePresence, motion } from 'motion/react'
import { useId } from 'react'
import { useWorkspaceStore } from '@/features/workspace'
import { useEffectsLevel, variants } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { CONTROL_CLASS, FieldShell } from '@/shared/ui/Field'
import { toast } from '@/shared/ui/toastStore'

interface DelegationStepsProps {
  workspace: Workspace
  analysis: DelegationAnalysis
  agentId: string
}

function stepChoices(count: number, current: number | undefined): number[] {
  const top = Math.min(LIMITS.delegationStep, Math.max(count, current ?? 0))
  return Array.from({ length: top }, (_, index) => index + 1)
}

export function DelegationSteps({ workspace, analysis, agentId }: DelegationStepsProps) {
  const id = useId()
  const reduced = useEffectsLevel() === 'reduced'
  const setDelegationStep = useWorkspaceStore((state) => state.setDelegationStep)
  const delegates = analysis.delegates.get(agentId) ?? []
  const nameOf = (target: string): string =>
    workspace.agents.find((agent) => agent.id === target)?.name ?? ''

  function change(toId: string, raw: string): void {
    const delegation = workspace.delegations.find(
      (item) => item.fromAgentId === agentId && item.toAgentId === toId,
    )
    if (delegation === undefined) return
    const result = setDelegationStep(delegation.id, raw === '' ? null : Number(raw))
    if (!result.ok) toast(result.error.message, { kind: 'error' })
  }

  return (
    <AnimatePresence initial={false}>
      {delegates.length >= 2 && (
        <motion.div
          key="steps"
          variants={reduced ? variants.reducedFade : variants.fade}
          initial="hidden"
          animate="visible"
          exit="exit"
        >
          <FieldShell
            label="Ordem dos sub-agentes"
            htmlFor={`${id}-0`}
            hint="A etapa 1 roda primeiro. Os da mesma etapa podem rodar juntos; a próxima espera a anterior terminar."
          >
            <ul className="flex flex-col gap-1.5">
              {delegates.map((toId, index) => {
                const step = delegationStepOf(analysis, agentId, toId)
                return (
                  <li key={toId} className="flex items-center gap-2">
                    <label
                      htmlFor={`${id}-${index}`}
                      className="text-text-2 min-w-0 flex-1 truncate text-sm"
                      title={nameOf(toId)}
                    >
                      {nameOf(toId)}
                    </label>
                    <select
                      id={`${id}-${index}`}
                      value={step === undefined ? '' : String(step)}
                      onChange={(event) => {
                        change(toId, event.target.value)
                      }}
                      className={cn(CONTROL_CLASS, 'h-8 w-32 shrink-0 text-xs')}
                    >
                      <option value="">Sem etapa</option>
                      {stepChoices(delegates.length, step).map((choice) => (
                        <option key={choice} value={choice}>
                          Etapa {choice}
                        </option>
                      ))}
                    </select>
                  </li>
                )
              })}
            </ul>
          </FieldShell>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
