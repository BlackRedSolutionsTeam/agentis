import { analyzeDelegations } from '../delegation'
import { normalizeExportOptions } from '../exportOptions'
import type { DelegationMode, Id, WorkflowInput, Workspace } from '../types'
import { entryAgents, planTeam, type TeamAgent } from './plan'

export interface RunPlanAgent {
  slug: string
  name: string
  model: string
  edits: boolean
}

export interface RunPlanStage {
  step: number
  agents: RunPlanAgent[]
}

export interface RunPlanOnDemand {
  slug: string
  name: string
  model: string
}

export interface RunPlanNested {
  from: string
  to: { slug: string; step: number | null }[]
}

export interface RunPlan {
  entry: string | null
  entries: string[]
  maxConcurrency: number
  delegationMode: DelegationMode
  inputs: WorkflowInput[]
  stages: RunPlanStage[]
  onDemand: RunPlanOnDemand[]
  nested: RunPlanNested[]
}

interface Target {
  id: Id
  step: number | null
}

export function runPlanOf(ws: Workspace): RunPlan {
  const team = planTeam(ws)
  const analysis = analyzeDelegations(ws)
  const order = new Map(ws.agents.map((agent, index) => [agent.id, index]))
  const teamOf = new Map<Id, TeamAgent>(team.agents.map((agent) => [agent.id, agent]))
  const slugOf = (id: Id): string => teamOf.get(id)?.slug ?? id
  const targetsOf = (from: Id): Target[] =>
    (analysis.delegates.get(from) ?? [])
      .map((id) => ({ id, step: analysis.steps.get(from)?.get(id) ?? null }))
      .sort(
        (a, b) =>
          (a.step ?? Number.POSITIVE_INFINITY) - (b.step ?? Number.POSITIVE_INFINITY) ||
          (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
      )

  const entryIds = entryAgents(team).map((agent) => agent.id)
  const entryId = entryIds.length === 1 ? entryIds[0] : undefined
  const { maxConcurrency, delegationMode } = normalizeExportOptions(ws.exportOptions)

  const stages: RunPlanStage[] = []
  const onDemand: RunPlanOnDemand[] = []
  for (const target of entryId === undefined ? [] : targetsOf(entryId)) {
    const member = teamOf.get(target.id)
    if (member === undefined) continue
    if (target.step === null) {
      onDemand.push({ slug: member.slug, name: member.name, model: member.model })
      continue
    }
    const agent = { slug: member.slug, name: member.name, model: member.model, edits: member.edits }
    const stage = stages.find((item) => item.step === target.step)
    if (stage === undefined) stages.push({ step: target.step, agents: [agent] })
    else stage.agents.push(agent)
  }

  const nested = ws.agents
    .filter((agent) => agent.id !== entryId && (analysis.delegates.get(agent.id)?.length ?? 0) > 0)
    .map((agent) => ({
      from: slugOf(agent.id),
      to: targetsOf(agent.id).map((target) => ({ slug: slugOf(target.id), step: target.step })),
    }))

  return {
    entry: entryId === undefined ? null : slugOf(entryId),
    entries: entryIds.map(slugOf),
    maxConcurrency,
    delegationMode,
    inputs: ws.inputs.map((input) => ({ ...input })),
    stages,
    onDemand,
    nested,
  }
}

function agentLabel(agent: { slug: string; model: string; edits?: boolean }): string {
  const details = [
    ...(agent.model.length === 0 ? [] : [`modelo \`${agent.model}\``]),
    ...(agent.edits === true ? ['edita arquivos'] : []),
  ]
  return details.length === 0 ? `\`${agent.slug}\`` : `\`${agent.slug}\` (${details.join(', ')})`
}

function nestedTarget(target: { slug: string; step: number | null }): string {
  return target.step === null ? `\`${target.slug}\`` : `\`${target.slug}\` (etapa ${target.step})`
}

export function renderRunPlan(plan: RunPlan): string {
  const lines: string[] = []
  if (plan.entry !== null) lines.push(`Entrada: \`${plan.entry}\`.`)
  else if (plan.entries.length > 0) {
    lines.push(`Entradas: ${plan.entries.map((slug) => `\`${slug}\``).join(', ')}.`)
  }
  const steps = [
    ...plan.stages.map(
      (stage) => `- Etapa ${stage.step} → ${stage.agents.map(agentLabel).join(', ')}`,
    ),
    ...(plan.onDemand.length === 0
      ? []
      : [`- Sob demanda → ${plan.onDemand.map(agentLabel).join(', ')}`]),
    ...plan.nested.map(
      (item) => `- \`${item.from}\` delega a ${item.to.map(nestedTarget).join(', ')}`,
    ),
  ]
  if (steps.length > 0) lines.push('', ...steps)
  lines.push(
    '',
    `Rode juntos os agentes da mesma etapa, no máximo ${plan.maxConcurrency} agentes ao mesmo tempo; os que editam arquivos rodam um de cada vez. Comece a etapa seguinte só quando a anterior terminar.`,
  )
  return lines.join('\n').trim()
}
