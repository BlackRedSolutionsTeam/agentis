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
    validateWorkspace(ws).filter(
      (issue) => issue.code === 'delegation-cycle' || issue.code === 'delegation-too-deep',
    )

  it('não avisa com uma cadeia de 2 agentes', () => {
    expect(delegationIssues(buildTeam(['A', 'B'], [[0, 1]]).ws)).toEqual([])
  })

  it('avisa a profundidade com 3 agentes e nomeia três destinos', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C'],
      [
        [0, 1],
        [1, 2],
      ],
    )
    const [issue, ...rest] = delegationIssues(ws)
    expect(rest).toEqual([])
    expect(issue).toMatchObject({
      code: 'delegation-too-deep',
      severity: 'warning',
      target: { kind: 'agent', id: ids[0] },
    })
    expect(issue?.message).toBe(
      'A cadeia A → B → C tem 3 agentes; passa do limite do Codex, do Cursor e do Gemini CLI. Na exportação, os níveis extras viram aproximação.',
    )
  })

  it('nomeia também o Claude Code com 4 agentes', () => {
    const { ws } = buildTeam(
      ['A', 'B', 'C', 'D'],
      [
        [0, 1],
        [1, 2],
        [2, 3],
      ],
    )
    const [issue] = delegationIssues(ws)
    expect(issue?.message).toContain('do Claude Code, do Codex, do Cursor e do Gemini CLI')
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
      'A, B e C delegam entre si em ciclo. Escreva nas instruções quando parar.',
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
