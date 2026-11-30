import { describe, expect, it } from 'vitest'
import { LIMITS } from './limits'
import { createTestContext } from './ops/testContext'
import type { Result } from './result'
import { buildTeam } from './teamFixture'
import type { Workspace } from './types'
import {
  addAgent,
  addSkill,
  addSkillFile,
  agentsOfSkill,
  asImportedWorkspace,
  connect,
  createWorkspace,
  describeAgentRemoval,
  describeSkillRemoval,
  disconnect,
  disconnectPair,
  duplicateWorkspace,
  importedName,
  moveNodes,
  removeAgent,
  removeSkill,
  removeSkillFile,
  setViewport,
  skillsOfAgent,
  updateAgent,
  updateSkill,
  updateSkillFile,
  updateWorkspace,
} from './workspaceOps'

function unwrap<T, E>(result: Result<T, E>): T {
  if (!result.ok) throw new Error(`esperava sucesso: ${JSON.stringify(result.error)}`)
  return result.value
}

function emptyWorkspace(): Workspace {
  return unwrap(createWorkspace('Meu time', createTestContext()))
}

describe('createWorkspace', () => {
  it('cria vazio com o nome aparado', () => {
    const ws = unwrap(createWorkspace('  Meu time  ', createTestContext()))
    expect(ws).toMatchObject({ name: 'Meu time', agents: [], skills: [], links: [] })
    expect(ws.viewport).toEqual({ x: 0, y: 0, zoom: 1 })
  })

  it('recusa nome vazio ou acima de 80 caracteres', () => {
    expect(createWorkspace('   ').ok).toBe(false)
    expect(createWorkspace('a'.repeat(81)).ok).toBe(false)
  })
})

describe('agentes', () => {
  it('cria com nome padrão, slug, cor em rodízio e posição', () => {
    const ctx = createTestContext()
    let ws = emptyWorkspace()
    const first = unwrap(addAgent(ws, { position: { x: 10, y: 20 } }, ctx))
    ws = first.workspace
    const second = unwrap(addAgent(ws, {}, ctx))
    expect(first.item).toMatchObject({
      name: 'Novo agente',
      slug: 'novo-agente',
      color: 'red',
      icon: 'bot',
      position: { x: 10, y: 20 },
    })
    expect(second.item.slug).toBe('novo-agente-2')
    expect(second.item.color).toBe('blue')
  })

  it('gera o slug do nome na criação e não o muda ao renomear', () => {
    const ctx = createTestContext()
    const { workspace, item } = unwrap(
      addAgent(emptyWorkspace(), { name: 'Revisor de Código' }, ctx),
    )
    expect(item.slug).toBe('revisor-de-codigo')
    const renamed = unwrap(updateAgent(workspace, item.id, { name: 'Outro nome' }, ctx))
    expect(renamed.agents[0]).toMatchObject({ name: 'Outro nome', slug: 'revisor-de-codigo' })
  })

  it('recusa slug inválido ou repetido e não altera nada', () => {
    const ctx = createTestContext()
    const a = unwrap(addAgent(emptyWorkspace(), { name: 'A' }, ctx))
    const b = unwrap(addAgent(a.workspace, { name: 'B' }, ctx))
    const invalid = updateAgent(b.workspace, b.item.id, { slug: 'Slug Ruim' }, ctx)
    const taken = updateAgent(b.workspace, b.item.id, { slug: 'a' }, ctx)
    expect(invalid).toMatchObject({ ok: false, error: { code: 'slug-invalid' } })
    expect(taken).toMatchObject({ ok: false, error: { code: 'slug-duplicated' } })
    expect(updateAgent(b.workspace, b.item.id, { slug: 'b' }, ctx).ok).toBe(true)
  })

  it('normaliza descrição para uma linha e valida limites', () => {
    const ctx = createTestContext()
    const { workspace, item } = unwrap(addAgent(emptyWorkspace(), {}, ctx))
    const updated = unwrap(
      updateAgent(workspace, item.id, { description: 'linha 1\n\nlinha 2' }, ctx),
    )
    expect(updated.agents[0]?.description).toBe('linha 1 linha 2')
    const tooLong = updateAgent(workspace, item.id, { description: 'x'.repeat(1025) }, ctx)
    expect(tooLong).toMatchObject({ ok: false, error: { code: 'description-too-long' } })
  })

  it('valida modelo, ferramentas, cor e ícone', () => {
    const ctx = createTestContext()
    const { workspace, item } = unwrap(addAgent(emptyWorkspace(), {}, ctx))
    const tools = unwrap(
      updateAgent(workspace, item.id, { tools: ['Read', 'Read', ' Bash '] }, ctx),
    )
    expect(tools.agents[0]?.tools).toEqual(['Read', 'Bash'])
    expect(updateAgent(workspace, item.id, { tools: ['a,b'] }, ctx).ok).toBe(false)
    expect(updateAgent(workspace, item.id, { model: 'm'.repeat(101) }, ctx).ok).toBe(false)
    expect(updateAgent(workspace, item.id, { color: 'magenta' }, ctx).ok).toBe(false)
    expect(updateAgent(workspace, item.id, { icon: 'nao-existe' }, ctx).ok).toBe(false)
    expect(updateAgent(workspace, item.id, { color: 'pink', icon: 'rocket' }, ctx).ok).toBe(true)
  })

  it('bloqueia a criação acima do limite', () => {
    const ws: Workspace = {
      ...emptyWorkspace(),
      agents: Array.from({ length: LIMITS.agents }, (_, index) => ({
        ...unwrap(addAgent(emptyWorkspace(), {}, createTestContext())).item,
        id: `a-${index}`,
      })),
    }
    expect(addAgent(ws)).toMatchObject({ ok: false, error: { code: 'limit-agents' } })
  })

  it('apaga o agente e as ligações, e mantém as skills', () => {
    const ctx = createTestContext()
    const agent = unwrap(addAgent(emptyWorkspace(), { name: 'A' }, ctx))
    const skill = unwrap(addSkill(agent.workspace, { name: 'S' }, ctx))
    const linked = unwrap(connect(skill.workspace, agent.item.id, skill.item.id, ctx))
    const removed = unwrap(removeAgent(linked.workspace, agent.item.id, ctx))
    expect(removed.agents).toHaveLength(0)
    expect(removed.links).toHaveLength(0)
    expect(removed.skills).toHaveLength(1)
    expect(removeAgent(removed, 'nao-existe').ok).toBe(false)
  })
})

describe('skills', () => {
  it('cria com slug próprio por tipo', () => {
    const ctx = createTestContext()
    const agent = unwrap(addAgent(emptyWorkspace(), { name: 'Revisor' }, ctx))
    const skill = unwrap(addSkill(agent.workspace, { name: 'Revisor' }, ctx))
    expect(skill.item.slug).toBe('revisor')
    const another = unwrap(addSkill(skill.workspace, { name: 'Revisor' }, ctx))
    expect(another.item.slug).toBe('revisor-2')
  })

  it('atualiza campos e recusa instruções acima de 100.000 caracteres', () => {
    const ctx = createTestContext()
    const { workspace, item } = unwrap(addSkill(emptyWorkspace(), {}, ctx))
    const updated = unwrap(updateSkill(workspace, item.id, { instructions: '# Passo' }, ctx))
    expect(updated.skills[0]?.instructions).toBe('# Passo')
    const tooLong = updateSkill(workspace, item.id, { instructions: 'x'.repeat(100_001) }, ctx)
    expect(tooLong).toMatchObject({ ok: false, error: { code: 'instructions-too-long' } })
  })

  it('apaga a skill e as ligações dela', () => {
    const ctx = createTestContext()
    const a = unwrap(addAgent(emptyWorkspace(), {}, ctx))
    const s = unwrap(addSkill(a.workspace, {}, ctx))
    const linked = unwrap(connect(s.workspace, a.item.id, s.item.id, ctx))
    const removed = unwrap(removeSkill(linked.workspace, s.item.id, ctx))
    expect(removed.skills).toHaveLength(0)
    expect(removed.links).toHaveLength(0)
    expect(removed.agents).toHaveLength(1)
  })
})

describe('arquivos de apoio', () => {
  function withSkill() {
    const ctx = createTestContext()
    const s = unwrap(addSkill(emptyWorkspace(), {}, ctx))
    return { ctx, ws: s.workspace, skillId: s.item.id }
  }

  it('adiciona, renomeia, edita e remove', () => {
    const { ctx, ws, skillId } = withSkill()
    const added = unwrap(
      addSkillFile(ws, skillId, { path: 'references/guia.md', content: 'oi' }, ctx),
    )
    const fileId = added.item.id
    const renamed = unwrap(
      updateSkillFile(added.workspace, skillId, fileId, { path: 'references/novo.md' }, ctx),
    )
    expect(renamed.skills[0]?.files[0]?.path).toBe('references/novo.md')
    const edited = unwrap(updateSkillFile(renamed, skillId, fileId, { content: 'tchau' }, ctx))
    expect(edited.skills[0]?.files[0]?.content).toBe('tchau')
    const removed = unwrap(removeSkillFile(edited, skillId, fileId, ctx))
    expect(removed.skills[0]?.files).toHaveLength(0)
  })

  it.each([
    '../x',
    '/x',
    'SKILL.md',
    'skill.MD',
    '.oculto',
    'a/b/c/d.md',
    'a//b',
    '',
    'notes.',
    'a./b.md',
    'a/b./c.md',
  ])('recusa o caminho "%s"', (path) => {
    const { ws, skillId } = withSkill()
    expect(addSkillFile(ws, skillId, { path })).toMatchObject({
      ok: false,
      error: { code: 'file-path-invalid' },
    })
  })

  it('recusa caminho repetido mesmo com outra caixa', () => {
    const { ctx, ws, skillId } = withSkill()
    const added = unwrap(addSkillFile(ws, skillId, { path: 'Guia.md' }, ctx))
    expect(addSkillFile(added.workspace, skillId, { path: 'guia.MD' }, ctx)).toMatchObject({
      ok: false,
      error: { code: 'file-path-duplicated' },
    })
  })

  it('respeita o limite de 20 arquivos e de conteúdo', () => {
    const { ctx, ws, skillId } = withSkill()
    let current = ws
    for (let index = 0; index < LIMITS.filesPerSkill; index += 1) {
      current = unwrap(addSkillFile(current, skillId, { path: `f${index}.md` }, ctx)).workspace
    }
    expect(addSkillFile(current, skillId, { path: 'extra.md' }, ctx)).toMatchObject({
      ok: false,
      error: { code: 'files-too-many' },
    })
    expect(
      addSkillFile(ws, skillId, { path: 'grande.md', content: 'x'.repeat(200_001) }, ctx).ok,
    ).toBe(false)
  })
})

describe('ligações', () => {
  function pair() {
    const ctx = createTestContext()
    const a = unwrap(addAgent(emptyWorkspace(), { name: 'A' }, ctx))
    const b = unwrap(addAgent(a.workspace, { name: 'B' }, ctx))
    const s = unwrap(addSkill(b.workspace, { name: 'S' }, ctx))
    return { ctx, ws: s.workspace, a: a.item.id, b: b.item.id, s: s.item.id }
  }

  it('liga uma skill a vários agentes', () => {
    const { ctx, ws, a, b, s } = pair()
    const first = unwrap(connect(ws, a, s, ctx))
    const second = unwrap(connect(first.workspace, b, s, ctx))
    expect(agentsOfSkill(second.workspace, s).map((agent) => agent.name)).toEqual(['A', 'B'])
    expect(skillsOfAgent(second.workspace, a).map((skill) => skill.name)).toEqual(['S'])
  })

  it('ignora ligação repetida e recusa ids inexistentes', () => {
    const { ctx, ws, a, s } = pair()
    const linked = unwrap(connect(ws, a, s, ctx))
    expect(connect(linked.workspace, a, s, ctx)).toMatchObject({
      ok: false,
      error: { code: 'link-duplicated', message: 'Já ligados.' },
    })
    expect(connect(ws, 'x', s).ok).toBe(false)
    expect(connect(ws, a, 'x').ok).toBe(false)
  })

  it('desliga por id e por par', () => {
    const { ctx, ws, a, s } = pair()
    const linked = unwrap(connect(ws, a, s, ctx))
    expect(unwrap(disconnect(linked.workspace, linked.item.id, ctx)).links).toHaveLength(0)
    expect(unwrap(disconnectPair(linked.workspace, a, s, ctx)).links).toHaveLength(0)
    expect(disconnect(ws, 'x').ok).toBe(false)
    expect(disconnectPair(ws, a, s).ok).toBe(false)
  })

  it('descreve o impacto da exclusão', () => {
    const { ctx, ws, a, b, s } = pair()
    const withLinks = unwrap(connect(unwrap(connect(ws, a, s, ctx)).workspace, b, s, ctx)).workspace
    expect(describeSkillRemoval(withLinks, s)?.message).toBe('Ligada a 2 agentes: A, B.')
    expect(describeAgentRemoval(withLinks, a)?.message).toBe('Ligado a 1 skill: S.')
    expect(describeSkillRemoval(ws, s)?.message).toBeNull()
    expect(describeSkillRemoval(ws, 'x')).toBeNull()
  })
})

describe('workspace', () => {
  it('renomeia e atualiza a descrição', () => {
    const ws = unwrap(updateWorkspace(emptyWorkspace(), { name: 'Novo', description: 'a\nb' }))
    expect(ws).toMatchObject({ name: 'Novo', description: 'a b' })
    expect(updateWorkspace(ws, { name: ' ' }).ok).toBe(false)
  })

  it('move nós em um passo só e ignora ids desconhecidos', () => {
    const ctx = createTestContext()
    const a = unwrap(addAgent(emptyWorkspace(), {}, ctx))
    const s = unwrap(addSkill(a.workspace, {}, ctx))
    const moved = moveNodes(
      s.workspace,
      [
        { id: a.item.id, position: { x: 5, y: 6 } },
        { id: s.item.id, position: { x: 7, y: 8 } },
      ],
      ctx,
    )
    expect(moved.agents[0]?.position).toEqual({ x: 5, y: 6 })
    expect(moved.skills[0]?.position).toEqual({ x: 7, y: 8 })
    expect(moveNodes(s.workspace, [{ id: 'x', position: { x: 1, y: 1 } }])).toBe(s.workspace)
    expect(moveNodes(s.workspace, [{ id: a.item.id, position: { x: NaN, y: 1 } }])).toBe(
      s.workspace,
    )
  })

  it('só troca o viewport quando ele muda e é válido', () => {
    const ws = emptyWorkspace()
    expect(setViewport(ws, { x: 0, y: 0, zoom: 1 })).toBe(ws)
    expect(setViewport(ws, { x: 1, y: 2, zoom: 0 })).toBe(ws)
    expect(setViewport(ws, { x: 1, y: 2, zoom: 1.5 }).viewport).toEqual({ x: 1, y: 2, zoom: 1.5 })
  })

  it('duplica com ids novos e ligações remapeadas', () => {
    const ctx = createTestContext()
    const a = unwrap(addAgent(emptyWorkspace(), {}, ctx))
    const s = unwrap(addSkill(a.workspace, {}, ctx))
    const f = unwrap(addSkillFile(s.workspace, s.item.id, { path: 'a.md' }, ctx))
    const l = unwrap(connect(f.workspace, a.item.id, s.item.id, ctx))
    const copy = unwrap(duplicateWorkspace(l.workspace, 'Cópia', ctx))
    const oldIds = [l.workspace.id, a.item.id, s.item.id, f.item.id, l.item.id]
    const newIds = [
      copy.id,
      copy.agents[0]?.id,
      copy.skills[0]?.id,
      copy.skills[0]?.files[0]?.id,
      copy.links[0]?.id,
    ]
    newIds.forEach((id) => {
      expect(oldIds).not.toContain(id)
    })
    expect(copy.links[0]).toMatchObject({
      agentId: copy.agents[0]?.id,
      skillId: copy.skills[0]?.id,
    })
    expect(copy.name).toBe('Cópia')
  })

  it('nomeia importações sem sobrescrever', () => {
    expect(importedName('Time', ['Time'])).toBe('Time (importado)')
    expect(importedName('Time', ['Time', 'Time (importado)'])).toBe('Time (importado 2)')
    const ws = emptyWorkspace()
    expect(asImportedWorkspace(ws, ['Outro']).name).toBe('Meu time')
    expect(asImportedWorkspace(ws, ['Meu time']).name).toBe('Meu time (importado)')
    expect(importedName('a'.repeat(80), ['x']).length).toBeLessThanOrEqual(80)
  })
})

describe('delegações no workspace', () => {
  it('removeAgent remove as delegações nos dois sentidos e mantém os outros agentes', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C'],
      [
        [0, 1],
        [1, 2],
        [2, 0],
      ],
    )
    const removed = unwrap(removeAgent(ws, ids[1] ?? ''))
    expect(removed.agents).toHaveLength(2)
    expect(removed.delegations.map((item) => [item.fromAgentId, item.toAgentId])).toEqual([
      [ids[2], ids[0]],
    ])
  })

  it('removeSkill não toca nas delegações', () => {
    const { ws, ids, skillIds } = buildTeam(['A', 'B'], [[0, 1]], [{ name: 'S', users: [0] }])
    const removed = unwrap(removeSkill(ws, skillIds[0] ?? ''))
    expect(removed.delegations).toEqual(ws.delegations)
    expect(removed.agents.map((agent) => agent.id)).toEqual(ids)
  })

  it('createWorkspace começa sem delegações', () => {
    expect(emptyWorkspace().delegations).toEqual([])
  })

  it('duplicateWorkspace remapeia as delegações para os novos ids', () => {
    const { ws, ids } = buildTeam(['A', 'B'], [[0, 1]])
    let counter = 0
    const copy = unwrap(
      duplicateWorkspace(ws, 'Cópia', {
        now: () => '2026-12-01T00:00:00.000Z',
        newId: () => `copy-${(counter += 1)}`,
      }),
    )
    const [delegation] = copy.delegations
    expect(copy.delegations).toHaveLength(1)
    expect(delegation?.id).not.toBe(ws.delegations[0]?.id)
    expect(delegation?.fromAgentId).toBe(copy.agents[0]?.id)
    expect(delegation?.toAgentId).toBe(copy.agents[1]?.id)
    expect(copy.agents.map((agent) => agent.id)).not.toContain(ids[0])
  })

  it('a mensagem de excluir agente traz ligações, delegações e quem o aciona', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C'],
      [
        [0, 1],
        [1, 2],
      ],
      [{ name: 'S', users: [1] }],
    )
    const impact = describeAgentRemoval(ws, ids[1] ?? '')
    expect(impact?.message).toBe(
      'Ligado a 1 skill: S. Delega para 1 agente: C. Acionado por 1 agente: A.',
    )
    expect(impact?.delegateNames).toEqual(['C'])
    expect(impact?.callerNames).toEqual(['A'])
    expect(describeAgentRemoval(ws, ids[0] ?? '')?.message).toBe('Delega para 1 agente: B.')
    expect(describeAgentRemoval(buildTeam(['Sozinho'], []).ws, 'x')).toBeNull()
  })
})
