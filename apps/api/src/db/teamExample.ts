import {
  addAgent,
  addSkill,
  connect,
  createWorkspace,
  delegate,
  type Added,
  type DomainError,
  type Result,
  type Workspace,
} from '@agentis/core'

export const TEAM_EXAMPLE_NAME = 'Exemplo: time com orquestrador'

function unwrap<T>(result: Result<Added<T>, DomainError>): Added<T> {
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

export function buildTeamExample(): Workspace {
  const created = createWorkspace(TEAM_EXAMPLE_NAME)
  if (!created.ok) throw new Error(created.error.message)
  let ws = created.value

  const lead = unwrap(
    addAgent(ws, {
      name: 'Líder de Entrega',
      description: 'Use para quebrar uma entrega em tarefas e distribuir para o time.',
      instructions: 'Entenda o objetivo, divida em partes e delegue cada parte ao agente certo.',
      color: 'cyan',
      icon: 'compass',
      position: { x: 0, y: 200 },
    }),
  )
  ws = lead.workspace
  const coder = unwrap(
    addAgent(ws, {
      name: 'Desenvolvedor',
      description: 'Use para escrever e alterar código.',
      instructions: 'Implemente a tarefa em passos pequenos e rode os testes.',
      color: 'green',
      icon: 'code',
      position: { x: 360, y: 80 },
    }),
  )
  ws = coder.workspace
  const reviewer = unwrap(
    addAgent(ws, {
      name: 'Revisor',
      description: 'Use para revisar o que o desenvolvedor entregou.',
      instructions: 'Leia o diff, aponte riscos e sugira ajustes objetivos.',
      color: 'purple',
      icon: 'shield-check',
      position: { x: 360, y: 320 },
    }),
  )
  ws = reviewer.workspace
  const tests = unwrap(
    addSkill(ws, {
      name: 'Rodar testes',
      description: 'Use para rodar a suíte de testes e resumir as falhas.',
      instructions: '1. Rode os testes.\n2. Resuma o que falhou e por quê.\n',
      position: { x: 720, y: 80 },
    }),
  )
  ws = tests.workspace
  const checklist = unwrap(
    addSkill(ws, {
      name: 'Checklist de revisão',
      description: 'Use ao revisar código: correção, legibilidade e riscos.',
      instructions: '- O comportamento novo tem teste?\n- Os nomes são claros?\n',
      position: { x: 720, y: 320 },
    }),
  )
  ws = checklist.workspace

  const links: [string, string][] = [
    [coder.item.id, tests.item.id],
    [reviewer.item.id, checklist.item.id],
  ]
  for (const [agentId, skillId] of links) ws = unwrap(connect(ws, agentId, skillId)).workspace
  const delegations: [string, string][] = [
    [lead.item.id, coder.item.id],
    [lead.item.id, reviewer.item.id],
  ]
  for (const [from, to] of delegations) ws = unwrap(delegate(ws, from, to)).workspace
  return ws
}
