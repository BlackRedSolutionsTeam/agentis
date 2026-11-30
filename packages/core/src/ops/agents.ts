import { domainError, type DomainError } from '../errors'
import { LIMITS } from '../limits'
import { err, ok, type Result } from '../result'
import { slugify, uniqueSlug } from '../slug'
import { AGENT_COLORS, type Agent, type Id, type Workspace } from '../types'
import { systemContext, type Added, type OpContext } from './context'
import {
  applyColor,
  applyDescription,
  applyIcon,
  applyInstructions,
  applyModel,
  applyName,
  applyPosition,
  applySlug,
  applyTools,
  runSteps,
  type AgentOnlyDraft,
  type AgentOnlyPatch,
  type CommonDraft,
  type CommonPatch,
  type SlugDraft,
  type SlugPatch,
  type Step,
} from './patchSteps'
import { agentSlugs, findAgent } from './queries'

export type AgentPatch = CommonPatch & AgentOnlyPatch & SlugPatch
export type NewAgentInput = Omit<AgentPatch, 'slug'>

export const DEFAULT_AGENT_NAME = 'Novo agente'
const DEFAULT_AGENT_SLUG = 'agente'

type AgentDraft = Agent & CommonDraft & AgentOnlyDraft & SlugDraft

function stepsFor(taken: readonly string[]): Step<AgentDraft, AgentPatch>[] {
  return [
    applyName,
    applyDescription,
    applyInstructions,
    applyPosition,
    applyModel,
    applyTools,
    applyColor,
    applyIcon,
    applySlug(taken),
  ]
}

export function addAgent(
  ws: Workspace,
  input: NewAgentInput = {},
  ctx: OpContext = systemContext,
): Result<Added<Agent>, DomainError> {
  if (ws.agents.length >= LIMITS.agents) {
    return err(
      domainError('limit-agents', `O workspace aceita no máximo ${LIMITS.agents} agentes.`),
    )
  }
  const now = ctx.now()
  const name = input.name ?? DEFAULT_AGENT_NAME
  const base: Agent = {
    id: ctx.newId(),
    slug: uniqueSlug(slugify(name, DEFAULT_AGENT_SLUG), agentSlugs(ws)),
    name: DEFAULT_AGENT_NAME,
    description: '',
    instructions: '',
    model: '',
    tools: [],
    color: AGENT_COLORS[ws.agents.length % AGENT_COLORS.length] ?? 'cyan',
    icon: 'bot',
    position: { x: 0, y: 0 },
    createdAt: now,
    updatedAt: now,
  }
  const built = runSteps<AgentDraft, AgentPatch>(base, { ...input, name }, stepsFor([]))
  if (!built.ok) return built
  const agent = built.value
  return ok({ workspace: { ...ws, agents: [...ws.agents, agent], updatedAt: now }, item: agent })
}

export function updateAgent(
  ws: Workspace,
  id: Id,
  patch: AgentPatch,
  ctx: OpContext = systemContext,
): Result<Workspace, DomainError> {
  const current = findAgent(ws, id)
  if (current === undefined) return err(domainError('not-found', 'Agente não encontrado.'))
  const now = ctx.now()
  const built = runSteps<AgentDraft, AgentPatch>(
    { ...current, tools: [...current.tools] },
    patch,
    stepsFor(agentSlugs(ws, id)),
  )
  if (!built.ok) return built
  const updated: Agent = { ...built.value, updatedAt: now }
  return ok({
    ...ws,
    agents: ws.agents.map((agent) => (agent.id === id ? updated : agent)),
    updatedAt: now,
  })
}

export function removeAgent(
  ws: Workspace,
  id: Id,
  ctx: OpContext = systemContext,
): Result<Workspace, DomainError> {
  if (findAgent(ws, id) === undefined)
    return err(domainError('not-found', 'Agente não encontrado.'))
  return ok({
    ...ws,
    agents: ws.agents.filter((agent) => agent.id !== id),
    links: ws.links.filter((link) => link.agentId !== id),
    delegations: ws.delegations.filter(
      (delegation) => delegation.fromAgentId !== id && delegation.toAgentId !== id,
    ),
    updatedAt: ctx.now(),
  })
}
