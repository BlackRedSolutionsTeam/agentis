import { describe, expect, it } from 'vitest'
import { LIMITS } from './limits'
import { createTestContext } from './ops/testContext'
import { buildTeam } from './teamFixture'
import type { Agent, Issue, Skill, Workspace } from './types'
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

  it('avisa um ciclo por grupo, no primeiro membro, sem virar erro', () => {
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

describe('avisos de desenho do time', () => {
  function codesOf(ws: Workspace, code: string): Issue[] {
    return validateWorkspace(ws).filter((issue) => issue.code === code)
  }

  it('nested-delegation: sub-agente que delega', () => {
    const { ws, ids } = buildTeam(
      ['Orq', 'Meio', 'Fim'],
      [
        [0, 1],
        [1, 2],
      ],
    )
    const issues = codesOf(ws, 'nested-delegation')
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ severity: 'warning', target: { kind: 'agent', id: ids[1] } })
    expect(issues[0]?.message).toBe(
      'Meio: No Claude Code sub-agentes não disparam outros agentes; mova a delegação para o orquestrador com `step`.',
    )
  })

  it('nested-delegation: não avisa com orquestrador só ou no modo sessions', () => {
    const flat = buildTeam(
      ['Orq', 'A', 'B'],
      [
        [0, 1],
        [0, 2],
      ],
    )
    expect(codesOf(flat.ws, 'nested-delegation')).toEqual([])
    const nested = buildTeam(
      ['Orq', 'Meio', 'Fim'],
      [
        [0, 1],
        [1, 2],
      ],
    )
    const sessions = {
      ...nested.ws,
      exportOptions: { ...nested.ws.exportOptions, delegationMode: 'sessions' as const },
    }
    expect(codesOf(sessions, 'nested-delegation')).toEqual([])
  })

  it('fan-in-conclusion: agente chamado por 3 sub-agentes', () => {
    const { ws, ids } = buildTeam(
      ['Orq', 'A', 'B', 'C', 'Juntar'],
      [
        [0, 1],
        [0, 2],
        [0, 3],
        [1, 4],
        [2, 4],
        [3, 4],
      ],
    )
    const issues = codesOf(ws, 'fan-in-conclusion')
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ severity: 'warning', target: { kind: 'agent', id: ids[4] } })
    expect(issues[0]?.message).toContain('é chamado por 3 sub-agentes (A, B, C)')
    expect(issues[0]?.message).toContain('`step` maior')
  })

  it('fan-in-conclusion: não avisa com 2 sub-agentes nem quando quem chama é raiz', () => {
    const two = buildTeam(
      ['Orq', 'A', 'B', 'Juntar'],
      [
        [0, 1],
        [0, 2],
        [1, 3],
        [2, 3],
      ],
    )
    expect(codesOf(two.ws, 'fan-in-conclusion')).toEqual([])
    const roots = buildTeam(
      ['X', 'Y', 'Z', 'Juntar'],
      [
        [0, 3],
        [1, 3],
        [2, 3],
      ],
    )
    expect(codesOf(roots.ws, 'fan-in-conclusion')).toEqual([])
  })

  function withReference(users: readonly number[], size: number): { ws: Workspace; skill: Skill } {
    const { ws, skillIds } = buildTeam(['A', 'B', 'C'], [], [{ name: 'Guia', users }])
    const skill = ws.skills.find((item) => item.id === skillIds[0])
    if (skill === undefined) throw new Error('skill')
    const big = { id: 'f-1', path: 'references/guia.md', content: 'x'.repeat(size) }
    const next = {
      ...ws,
      skills: ws.skills.map((item) => (item.id === skill.id ? { ...item, files: [big] } : item)),
    }
    return { ws: next, skill }
  }

  it('large-reference: arquivo grande numa skill de 3 agentes', () => {
    const { ws, skill } = withReference([0, 1, 2], LIMITS.largeReferenceChars + 1)
    const issues = codesOf(ws, 'large-reference')
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      severity: 'warning',
      target: { kind: 'skill', id: skill.id, field: 'file:references/guia.md' },
    })
    expect(issues[0]?.message).toContain('Divida por seção')
  })

  it('large-reference: não avisa com 2 agentes nem com arquivo no limite', () => {
    expect(
      codesOf(withReference([0, 1], LIMITS.largeReferenceChars + 1).ws, 'large-reference'),
    ).toEqual([])
    expect(
      codesOf(withReference([0, 1, 2], LIMITS.largeReferenceChars).ws, 'large-reference'),
    ).toEqual([])
  })

  it('heavy-agent-prompt: instruções do agente e das skills passam de 60 000', () => {
    const { ws, agent, skill } = build()
    const half = LIMITS.heavyAgentPromptChars / 2
    const heavy = {
      ...ws,
      agents: ws.agents.map((item) =>
        item.id === agent.id ? { ...item, instructions: 'a'.repeat(half) } : item,
      ),
      skills: ws.skills.map((item) =>
        item.id === skill.id ? { ...item, instructions: 's'.repeat(half + 1) } : item,
      ),
    }
    const issues = codesOf(heavy, 'heavy-agent-prompt')
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({
      severity: 'warning',
      target: { kind: 'agent', id: agent.id },
    })
    const light = {
      ...heavy,
      skills: heavy.skills.map((item) => ({ ...item, instructions: 's'.repeat(half) })),
    }
    expect(codesOf(light, 'heavy-agent-prompt')).toEqual([])
  })
})
