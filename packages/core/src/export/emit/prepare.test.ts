import { describe, expect, it } from 'vitest'
import { buildTwoAgentsThreeSkills } from '../exportFixtures'
import { prepareExport } from './prepare'

describe('prepareExport', () => {
  it('liga cada agente às skills na ordem das ligações e devolve os agentes de cada skill', () => {
    const plan = prepareExport(buildTwoAgentsThreeSkills())
    expect(plan.agents.map((agent) => agent.skills.map((skill) => skill.slug))).toEqual([
      ['padrao-de-api', 'tratamento-de-erros'],
      ['tratamento-de-erros', 'guia-de-estilo'],
    ])
    expect(plan.skills.map((skill) => skill.agentSlugs)).toEqual([
      ['dev-api'],
      ['dev-api', 'revisor-de-codigo'],
      ['revisor-de-codigo'],
    ])
    expect(plan.warnings).toEqual([])
  })

  it('troca slug inválido pelo derivado do nome e resolve repetição', () => {
    const ws = buildTwoAgentsThreeSkills()
    const broken = {
      ...ws,
      agents: ws.agents.map((agent, index) => ({
        ...agent,
        slug: index === 0 ? 'Nome Inválido/../x' : 'nome-invalido-x',
      })),
    }
    const plan = prepareExport(broken)
    expect(plan.agents.map((agent) => agent.slug)).toEqual(['nome-invalido-x', 'nome-invalido-x-2'])
  })

  it('troca nomes reservados do Windows e do Claude', () => {
    const ws = buildTwoAgentsThreeSkills()
    const reserved = {
      ...ws,
      agents: ws.agents.map((agent, index) => ({ ...agent, slug: index === 0 ? 'con' : 'aux' })),
      skills: ws.skills.map((skill, index) => ({
        ...skill,
        slug: ['anthropic-skills-x', 'synced', 'ok'][index] ?? 'ok',
      })),
    }
    const plan = prepareExport(reserved)
    expect(plan.agents.map((agent) => agent.slug)).toEqual(['app-con', 'app-aux'])
    expect(plan.skills.map((skill) => skill.slug)).toEqual([
      'app-anthropic-skills-x',
      'app-synced',
      'ok',
    ])
  })

  it('descarta arquivo que coincide com a pasta de outro', () => {
    const ws = buildTwoAgentsThreeSkills()
    const target = ws.skills[0]
    if (!target) throw new Error('Skill ausente')
    const conflicting = {
      ...ws,
      skills: ws.skills.map((skill) =>
        skill.id === target.id
          ? { ...skill, files: [...skill.files, { id: 'z', path: 'references', content: 'x' }] }
          : skill,
      ),
    }
    const plan = prepareExport(conflicting)
    expect(plan.skills[0]?.files.map((file) => file.path)).toEqual([
      'references/endpoints.md',
      'scripts/check.sh',
    ])
    expect(plan.warnings.map((warning) => warning.code)).toEqual(['file-skipped'])
  })

  it('normaliza quebras de linha, BOM e caracteres inválidos', () => {
    const ws = buildTwoAgentsThreeSkills()
    const bom = String.fromCharCode(0xfeff)
    const nul = String.fromCharCode(0)
    const lone = String.fromCharCode(0xd800)
    const dirty = {
      ...ws,
      agents: ws.agents.map((agent) => ({
        ...agent,
        instructions: `${bom}a\r\nb\rc${nul}d${lone}e`,
      })),
    }
    const plan = prepareExport(dirty)
    expect(plan.agents[0]?.instructions).toBe(`a\nb\ncd${String.fromCharCode(0xfffd)}e`)
  })

  it('pula com aviso o arquivo de apoio cujo caminho final seria inseguro', () => {
    const ws = buildTwoAgentsThreeSkills()
    const withBad = {
      ...ws,
      skills: ws.skills.map((skill, index) =>
        index === 0
          ? {
              ...skill,
              files: [
                { id: 'f-dot', path: 'notes.', content: 'x' },
                { id: 'f-ok', path: 'references/ok.md', content: 'ok' },
              ],
            }
          : skill,
      ),
    }
    const plan = prepareExport(withBad)
    expect(plan.skills[0]?.files.map((file) => file.path)).toEqual(['references/ok.md'])
    expect(plan.warnings.map((warning) => warning.code)).toEqual(['file-skipped'])
  })
})
