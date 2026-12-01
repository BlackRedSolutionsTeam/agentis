import { createTestContext } from '../ops/testContext'
import type { Result } from '../result'
import {
  addAgent,
  addSkill,
  addSkillFile,
  connect,
  createWorkspace,
  delegate,
  setExportOptions,
  updateAgent,
  updateSkill,
} from '../workspaceOps'
import type { Added } from '../workspaceOps'
import type { Workspace } from '../types'
import type { ExportContext } from './buildExport'

export const EXPORT_CONTEXT: ExportContext = {
  app: { name: 'Agentis', version: '0.1.0' },
  exportedAt: '2026-11-30T15:00:00.000Z',
}

export function unwrap<T, E>(result: Result<T, E>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

export function addedWorkspace<T>(result: Result<Added<T>, unknown>): Workspace {
  return unwrap(result).workspace
}

export function withOptions(
  ws: Workspace,
  patch: Parameters<typeof setExportOptions>[1],
): Workspace {
  return unwrap(setExportOptions(ws, patch))
}

export function buildTwoAgentsThreeSkills(options: { board?: boolean } = {}): Workspace {
  const ctx = createTestContext()
  let ws = unwrap(createWorkspace('Time de API', ctx))

  const api = unwrap(
    addAgent(
      ws,
      {
        name: 'Dev API',
        description: 'Implementa endpoints seguindo o padrão do time.',
        instructions: 'Implemente endpoints seguindo as skills ligadas.\n\nResponda em português.',
        model: 'sonnet',
        tools: ['Read', 'Grep', 'Edit'],
      },
      ctx,
    ),
  )
  ws = api.workspace
  const reviewer = unwrap(
    addAgent(
      ws,
      {
        name: 'Revisor de código',
        description: 'Revisa PRs. Use ao final de cada tarefa.',
        instructions: 'Revise o diff e aponte riscos.',
      },
      ctx,
    ),
  )
  ws = reviewer.workspace

  const standard = unwrap(
    addSkill(
      ws,
      {
        name: 'Padrão de API',
        description: 'Regras de rotas, status e erros. Use ao criar endpoints.',
        instructions: '# Padrão de API\n\nUse REST e status HTTP corretos.',
      },
      ctx,
    ),
  )
  ws = standard.workspace
  const errors = unwrap(
    addSkill(
      ws,
      {
        name: 'Tratamento de erros',
        description: 'Como falhar cedo e com contexto.',
        instructions: 'Nunca engula erros.',
      },
      ctx,
    ),
  )
  ws = errors.workspace
  const style = unwrap(
    addSkill(
      ws,
      {
        name: 'Guia de estilo',
        description: 'Convenções de código do time.',
        instructions: 'Sem comentários no código.',
      },
      ctx,
    ),
  )
  ws = style.workspace

  ws = addedWorkspace(
    addSkillFile(
      ws,
      standard.item.id,
      { path: 'references/endpoints.md', content: '# Endpoints\n\nGET /ping\n' },
      ctx,
    ),
  )
  ws = addedWorkspace(
    addSkillFile(ws, standard.item.id, { path: 'scripts/check.sh', content: 'echo ok' }, ctx),
  )

  ws = addedWorkspace(connect(ws, api.item.id, standard.item.id, ctx))
  ws = addedWorkspace(connect(ws, api.item.id, errors.item.id, ctx))
  ws = addedWorkspace(connect(ws, reviewer.item.id, errors.item.id, ctx))
  ws = addedWorkspace(connect(ws, reviewer.item.id, style.item.id, ctx))
  return withOptions(ws, { board: options.board ?? false })
}

export function patchAgent(
  ws: Workspace,
  index: number,
  patch: Parameters<typeof updateAgent>[2],
): Workspace {
  const agent = ws.agents[index]
  if (!agent) throw new Error(`Agente ${index} não existe`)
  return unwrap(updateAgent(ws, agent.id, patch))
}

export function patchSkill(
  ws: Workspace,
  index: number,
  patch: Parameters<typeof updateSkill>[2],
): Workspace {
  const skill = ws.skills[index]
  if (!skill) throw new Error(`Skill ${index} não existe`)
  return unwrap(updateSkill(ws, skill.id, patch))
}

export interface DelegationChainOptions {
  cycle?: boolean
  skillOnLast?: boolean
  board?: boolean
}

export function buildDelegationChain(
  count: number,
  options: DelegationChainOptions = {},
): Workspace {
  const ctx = createTestContext()
  let ws = unwrap(createWorkspace('Cadeia', ctx))
  const ids: string[] = []
  for (let index = 1; index <= count; index += 1) {
    const added = unwrap(
      addAgent(
        ws,
        {
          name: `Agente ${index}`,
          description: `Descrição do agente ${index}.`,
          instructions: `Instruções do agente ${index}.`,
        },
        ctx,
      ),
    )
    ws = added.workspace
    ids.push(added.item.id)
  }
  ids.slice(1).forEach((to, index) => {
    ws = addedWorkspace(delegate(ws, ids[index] ?? '', to, ctx))
  })
  const first = ids[0]
  const last = ids[ids.length - 1]
  if (options.cycle === true && first !== undefined && last !== undefined) {
    ws = addedWorkspace(delegate(ws, last, first, ctx))
  }
  if (options.skillOnLast === true && last !== undefined) {
    const skill = unwrap(
      addSkill(
        ws,
        { name: 'Skill final', description: 'Skill do último agente.', instructions: 'Faça.' },
        ctx,
      ),
    )
    ws = addedWorkspace(connect(skill.workspace, last, skill.item.id, ctx))
  }
  return withOptions(ws, { board: options.board ?? false })
}

export function buildExampleTeam(options: { board?: boolean } = {}): Workspace {
  const ctx = createTestContext()
  let ws = unwrap(createWorkspace('Time Exemplo', ctx))
  const ids: string[] = []
  for (const [name, description] of [
    ['Coordenador', 'Coordena o trabalho do time.'],
    ['Revisor de Código', 'Revisa mudanças de código.'],
    ['Redator Técnico', 'Escreve a documentação.'],
    ['Analista de Testes', 'Analisa a cobertura de testes.'],
  ] as const) {
    const added = unwrap(
      addAgent(ws, { name, description, instructions: `Instruções de ${name}.` }, ctx),
    )
    ws = added.workspace
    ids.push(added.item.id)
  }
  const [coordinator = '', reviewer = '', writer = '', analyst = ''] = ids
  ws = addedWorkspace(delegate(ws, coordinator, reviewer, ctx))
  ws = addedWorkspace(delegate(ws, coordinator, writer, ctx))
  ws = addedWorkspace(delegate(ws, reviewer, analyst, ctx))
  const skill = unwrap(
    addSkill(
      ws,
      { name: 'Revisão', description: 'Como revisar.', instructions: 'Revise com cuidado.' },
      ctx,
    ),
  )
  ws = addedWorkspace(connect(skill.workspace, reviewer, skill.item.id, ctx))
  return withOptions(ws, { board: options.board ?? false })
}
