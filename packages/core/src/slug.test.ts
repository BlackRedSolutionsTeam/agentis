import { describe, expect, it } from 'vitest'
import { isValidSlug, slugAfterRename, slugify, uniqueSlug } from './slug'
import { createTestContext } from './ops/testContext'
import { addAgent, addSkill, createWorkspace, updateAgent, updateSkill } from './workspaceOps'

describe('slugify', () => {
  it('remove acentos, passa para minúsculas e junta com hífen', () => {
    expect(slugify('Revisor de Código', 'agente')).toBe('revisor-de-codigo')
  })

  it('junta separadores repetidos e tira hífens das pontas', () => {
    expect(slugify('  --Meu   Agente!!  ', 'agente')).toBe('meu-agente')
  })

  it('descarta o que vem antes da primeira letra', () => {
    expect(slugify('123 Testes', 'skill')).toBe('testes')
  })

  it('usa o padrão quando nada sobra', () => {
    expect(slugify('!!!', 'skill')).toBe('skill')
    expect(slugify('日本語', 'agente')).toBe('agente')
  })

  it('corta em 64 caracteres sem deixar hífen no fim', () => {
    const slug = slugify(`${'a'.repeat(63)} b`, 'agente')
    expect(slug.length).toBeLessThanOrEqual(64)
    expect(slug.endsWith('-')).toBe(false)
    expect(isValidSlug(slug)).toBe(true)
  })
})

describe('uniqueSlug', () => {
  it('mantém o slug livre', () => {
    expect(uniqueSlug('revisor', ['outro'])).toBe('revisor')
  })

  it('acrescenta -2, -3 em conflito', () => {
    expect(uniqueSlug('revisor', ['revisor'])).toBe('revisor-2')
    expect(uniqueSlug('revisor', ['revisor', 'revisor-2'])).toBe('revisor-3')
  })

  it('respeita o limite de 64 caracteres no sufixo', () => {
    const base = 'a'.repeat(64)
    const result = uniqueSlug(base, [base])
    expect(result.length).toBeLessThanOrEqual(64)
    expect(result.endsWith('-2')).toBe(true)
  })
})

describe('isValidSlug', () => {
  it.each(['a', 'revisor-de-codigo', 'a1-b2'])('aceita %s', (slug) => {
    expect(isValidSlug(slug)).toBe(true)
  })

  it.each(['', '1a', '-a', 'a-', 'a--b', 'A', 'a_b', 'a'.repeat(65)])('recusa "%s"', (slug) => {
    expect(isValidSlug(slug)).toBe(false)
  })
})

describe('slugAfterRename', () => {
  it('troca o slug de um agente recém-criado pelo do nome novo', () => {
    expect(slugAfterRename('agent', 'novo-agente', 'Revisor de Código', [])).toBe(
      'revisor-de-codigo',
    )
    expect(slugAfterRename('agent', 'novo-agente-2', 'Revisor de Código', ['novo-agente'])).toBe(
      'revisor-de-codigo',
    )
  })

  it('troca o slug de uma skill recém-criada', () => {
    expect(slugAfterRename('skill', 'nova-skill-3', 'Geração de testes', [])).toBe(
      'geracao-de-testes',
    )
  })

  it('evita colisão com outro slug', () => {
    expect(slugAfterRename('agent', 'novo-agente', 'Revisor', ['revisor'])).toBe('revisor-2')
  })

  it('não mexe em slug que o usuário já escolheu', () => {
    expect(slugAfterRename('agent', 'meu-slug', 'Outro nome', [])).toBeNull()
    expect(slugAfterRename('skill', 'novo-agente', 'Outro nome', [])).toBeNull()
  })

  it('não propõe o mesmo slug', () => {
    expect(slugAfterRename('agent', 'novo-agente', 'Novo agente', [])).toBeNull()
    expect(slugAfterRename('agent', 'novo-agente-2', 'Novo agente', ['novo-agente'])).toBeNull()
  })
})

describe('fluxo de criar e renomear', () => {
  it('agente criado sem nome e renomeado ao sair do campo termina com o slug do nome', () => {
    const ctx = createTestContext()
    const created = createWorkspace('Time', ctx)
    if (!created.ok) throw new Error('workspace')
    const added = addAgent(created.value, {}, ctx)
    if (!added.ok) throw new Error('agente')
    let ws = added.value.workspace
    const id = added.value.item.id
    for (const typed of ['R', 'Re', 'Revisor de Código']) {
      const result = updateAgent(ws, id, { name: typed }, ctx)
      if (!result.ok) throw new Error('nome')
      ws = result.value
    }
    const agent = ws.agents[0]
    if (agent === undefined) throw new Error('agente')
    expect(agent.slug).toBe('novo-agente')
    const next = slugAfterRename('agent', agent.slug, agent.name, [])
    expect(next).toBe('revisor-de-codigo')
    const renamed = updateAgent(ws, id, { slug: next ?? '' }, ctx)
    expect(renamed.ok && renamed.value.agents[0]?.slug).toBe('revisor-de-codigo')
  })

  it('skill criada sem nome e renomeada termina com o slug do nome', () => {
    const ctx = createTestContext()
    const created = createWorkspace('Time', ctx)
    if (!created.ok) throw new Error('workspace')
    const added = addSkill(created.value, {}, ctx)
    if (!added.ok) throw new Error('skill')
    const renamed = updateSkill(
      added.value.workspace,
      added.value.item.id,
      { name: 'Cobertura de testes' },
      ctx,
    )
    if (!renamed.ok) throw new Error('nome')
    const skill = renamed.value.skills[0]
    if (skill === undefined) throw new Error('skill')
    expect(slugAfterRename('skill', skill.slug, skill.name, [])).toBe('cobertura-de-testes')
  })
})
