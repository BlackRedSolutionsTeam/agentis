import { createTestContext } from './ops/testContext'
import type { Id, Workspace } from './types'
import { addAgent, addSkill, connect, createWorkspace, delegate } from './workspaceOps'

export type TeamEdge = readonly [from: number, to: number]

export interface TeamFixture {
  ws: Workspace
  ids: Id[]
  skillIds: Id[]
}

function unwrapValue<T, E>(result: { ok: true; value: T } | { ok: false; error: E }): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

export function buildTeam(
  names: readonly string[],
  delegations: readonly TeamEdge[],
  skills: readonly { name: string; users: readonly number[] }[] = [],
): TeamFixture {
  const ctx = createTestContext()
  let ws = unwrapValue(createWorkspace('Time', ctx))
  const ids: Id[] = []
  for (const name of names) {
    const added = unwrapValue(
      addAgent(
        ws,
        { name, description: `Descrição de ${name}.`, instructions: `Instruções de ${name}.` },
        ctx,
      ),
    )
    ws = added.workspace
    ids.push(added.item.id)
  }
  for (const [from, to] of delegations) {
    ws = unwrapValue(delegate(ws, ids[from] ?? '', ids[to] ?? '', ctx)).workspace
  }
  const skillIds: Id[] = []
  for (const skill of skills) {
    const added = unwrapValue(
      addSkill(
        ws,
        { name: skill.name, description: `Descrição de ${skill.name}.`, instructions: 'Faça.' },
        ctx,
      ),
    )
    ws = added.workspace
    skillIds.push(added.item.id)
    for (const user of skill.users) {
      ws = unwrapValue(connect(ws, ids[user] ?? '', added.item.id, ctx)).workspace
    }
  }
  return { ws, ids, skillIds }
}
