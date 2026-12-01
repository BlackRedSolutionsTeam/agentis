import { describe, expect, it } from 'vitest'
import { LIMITS } from './limits'
import { createTestContext } from './ops/testContext'
import { buildTeam } from './teamFixture'
import type { Agent, Skill, Workspace } from './types'
import { validateWorkspace, hasBlockingIssues, countIssues } from './validateWorkspace'
import {
  addAgent,
  addSkill,
  connect,
  createWorkspace,
  updateAgent,
  updateSkill,
} from './workspaceOps'

const ctx = createTestContext()

function build(): { ws: Workspace; agent: Agent; skill: Skill } {
  const created = createWorkspace('W', ctx)
  if (!created.ok) throw new Error('workspace')
  const agent = addAgent(created.value, { name: 'A', description: 'd', instructions: 'i' }, ctx)
  if (!agent.ok) throw new Error('agent')
  const skill = addSkill(
    agent.value.workspace,
    { name: 'S', description: 'd', instructions: 'i' },
    ctx,
  )
  if (!skill.ok) throw new Error('skill')
  const link = connect(skill.value.workspace, agent.value.item.id, skill.value.item.id, ctx)
  if (!link.ok) throw new Error('link')
  return { ws: link.value.workspace, agent: agent.value.item, skill: skill.value.item }
}

function codes(ws: Workspace): string[] {
  return validateWorkspace(ws).map((issue) => issue.code)
}

describe('validateWorkspace', () => {
  it('não acusa nada em um workspace completo', () => {
    const { ws } = build()
    expect(validateWorkspace(ws)).toEqual([])
  })

  it('exige ao menos um agente', () => {
    const created = createWorkspace('W', ctx)
    if (!created.ok) throw new Error('workspace')
    const issues = validateWorkspace(created.value)
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ code: 'workspace-empty', severity: 'error' })
  })

  it('marca descrição e instruções ausentes como erro, com o campo', () => {
    const { ws, agent, skill } = build()
    const a = updateAgent(ws, agent.id, { description: '', instructions: '  ' }, ctx)
    if (!a.ok) throw new Error('a')
    const s = updateSkill(a.value, skill.id, { description: '', instructions: '' }, ctx)
    if (!s.ok) throw new Error('s')
    const issues = validateWorkspace(s.value)
    expect(issues.map((i) => `${i.target.kind}:${i.code}:${i.target.field}`)).toEqual([
      'agent:description-missing:description',
      'agent:instructions-missing:instructions',
      'skill:description-missing:description',
      'skill:instructions-missing:instructions',
    ])
    expect(hasBlockingIssues(issues)).toBe(true)
  })

  it('avisa skill solta sem bloquear', () => {
    const { ws, skill } = build()
    const loose = { ...ws, links: [] }
    const issues = validateWorkspace(loose)
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      code: 'skill-orphan',
      severity: 'warning',
      target: { kind: 'skill', id: skill.id },
    })
    expect(hasBlockingIssues(issues)).toBe(false)
  })

  it('avisa skill com mais de 500 linhas', () => {
    const { ws, skill } = build()
    const big = updateSkill(ws, skill.id, { instructions: 'linha\n'.repeat(500) }, ctx)
    if (!big.ok) throw new Error('big')
    expect(codes(big.value)).toContain('skill-too-long')
    const ok = updateSkill(ws, skill.id, { instructions: 'linha\n'.repeat(499) }, ctx)
    if (!ok.ok) throw new Error('ok')
    expect(codes(ok.value)).not.toContain('skill-too-long')
  })

  it('avisa agente com mais de 32 skills', () => {
    const { ws, agent } = build()
    let current = ws
    for (let index = 0; index < LIMITS.skillsPerAgentWarning; index += 1) {
      const skill = addSkill(
        current,
        { name: `S${index}`, description: 'd', instructions: 'i' },
        ctx,
      )
      if (!skill.ok) throw new Error('skill')
      const link = connect(skill.value.workspace, agent.id, skill.value.item.id, ctx)
      if (!link.ok) throw new Error('link')
      current = link.value.workspace
    }
    const issues = validateWorkspace(current)
    expect(issues.map((i) => i.code)).toEqual(['agent-too-many-skills'])
    expect(issues[0]?.severity).toBe('warning')
  })

  it('acusa slug repetido por tipo, não entre tipos', () => {
    const { ws, agent } = build()
    const sameSlugSkill = addSkill(ws, { name: 'A', description: 'd', instructions: 'i' }, ctx)
    if (!sameSlugSkill.ok) throw new Error('skill')
    expect(sameSlugSkill.value.item.slug).toBe(agent.slug)
    expect(codes(sameSlugSkill.value.workspace)).not.toContain('slug-duplicated')
    const twin = { ...ws, agents: [...ws.agents, { ...agent, id: 'outro' }] }
    expect(codes(twin)).toContain('slug-duplicated')
  })

  it('acusa limite excedido', () => {
    const { ws, agent } = build()
    const many = {
      ...ws,
      agents: Array.from({ length: LIMITS.agents + 1 }, (_, index) => ({
        ...agent,
        id: `a${index}`,
        slug: `a${index}`,
      })),
    }
    expect(codes(many)).toContain('limit-exceeded')
  })

  it('conta erros e avisos', () => {
    const { ws } = build()
    const issues = validateWorkspace({ ...ws, links: [], agents: [] })
    expect(countIssues(issues)).toEqual({ errors: 1, warnings: 1 })
  })
})

describe('validateWorkspace: delegação', () => {
  const delegationIssues = (ws: Workspace) =>
    validateWorkspace(ws).filter((issue) => issue.code === 'delegation-cycle')

  it('não avisa com uma cadeia de 2 agentes', () => {
    expect(delegationIssues(buildTeam(['A', 'B'], [[0, 1]]).ws)).toEqual([])
  })

  const chainEdges = (count: number) =>
    Array.from({ length: count - 1 }, (_, index) => [index, index + 1] as const)
  const chainNames = ['Agente 1', 'Agente 2', 'Agente 3', 'Agente 4', 'Agente 5', 'Agente 6']

  it('não avisa corte em cadeias de 3 e de 5 agentes com a profundidade padrão', () => {
    for (const count of [3, 5]) {
      const { ws } = buildTeam(chainNames.slice(0, count), chainEdges(count))
      expect(validateWorkspace(ws).filter((issue) => issue.code.startsWith('delegation'))).toEqual(
        [],
      )
    }
  })

  it('avisa o corte de uma cadeia de 6 com profundidade 5, nomeando quem será recusado', () => {
    const { ws, ids } = buildTeam(chainNames, chainEdges(6))
    const cuts = validateWorkspace(ws).filter((issue) => issue.code === 'delegation-cut')
    expect(cuts).toHaveLength(1)
    expect(cuts[0]?.severity).toBe('warning')
    expect(cuts[0]?.target.id).toBe(ids[5])
    expect(cuts[0]?.message).toBe(
      'Esta cadeia tem 6 agentes, mas o máximo é 5: o pedido ao Agente 6 não será feito. Aumente a profundidade ou encurte a cadeia.',
    )
    expect(hasBlockingIssues(validateWorkspace(ws))).toBe(false)
  })

  it('não avisa o corte quando a profundidade escolhida comporta a cadeia', () => {
    const { ws } = buildTeam(chainNames, chainEdges(6))
    const deeper = { ...ws, exportOptions: { ...ws.exportOptions, maxDepth: 6 } }
    expect(validateWorkspace(deeper).some((issue) => issue.code === 'delegation-cut')).toBe(false)
  })

  it('avisa um ciclo por grupo, no primeiro membro, e não bloqueia a exportação', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C', 'D', 'E'],
      [
        [0, 1],
        [1, 2],
        [2, 0],
        [3, 4],
        [4, 3],
      ],
    )
    const cycles = delegationIssues(ws).filter((issue) => issue.code === 'delegation-cycle')
    expect(cycles.map((issue) => issue.target.id)).toEqual([ids[0], ids[3]])
    expect(cycles[0]?.message).toBe(
      'Ciclo: A → B → C → A. Tudo bem: cada agente pode atuar até 2 vezes na cadeia. Diga nas instruções quando parar.',
    )
    expect(hasBlockingIssues(validateWorkspace(ws))).toBe(false)
  })

  it('erra quando as delegações passam do limite', () => {
    const { ws } = buildTeam(['A', 'B'], [])
    const full = {
      ...ws,
      delegations: Array.from({ length: LIMITS.delegations + 1 }, (_, index) => ({
        id: `d-${index}`,
        fromAgentId: 'x',
        toAgentId: 'y',
        createdAt: '',
      })),
    }
    expect(validateWorkspace(full)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'limit-exceeded',
          message: `O workspace tem ${LIMITS.delegations + 1} delegações; o limite é ${LIMITS.delegations}.`,
        }),
      ]),
    )
  })
})
