import { describe, expect, it } from 'vitest'
import { LIMITS } from '../limits'
import { createTestContext } from '../ops/testContext'
import { addSkillFile } from '../ops/skillFiles'
import { buildTeam } from '../teamFixture'
import { createWorkspace } from '../workspaceOps'
import {
  TEAM_SKILL_LIMITS,
  fitsTeamSkillLimits,
  teamSkillFiles,
  teamSkillName,
  teamSkillNames,
} from './index'

function unwrap<T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

describe('teamSkillName', () => {
  it('usa só o workflow quando não há projeto', () => {
    expect(teamSkillName({ workflowName: 'Atendimento', projectName: null })).toBe('atendimento')
  })

  it('junta projeto e workflow com hífen, sem acento nem espaço', () => {
    expect(
      teamSkillName({ workflowName: 'Triagem de Pedidos', projectName: 'Vendas Brasil' }),
    ).toBe('vendas-brasil-triagem-de-pedidos')
  })

  it('cabe em 64 caracteres sem hífen no fim', () => {
    const name = teamSkillName({ workflowName: 'w'.repeat(40), projectName: `${'p'.repeat(23)} x` })
    expect(name.length).toBeLessThanOrEqual(LIMITS.slug)
    expect(name).toMatch(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
  })

  it('usa um nome reserva quando o nome não tem letras', () => {
    expect(teamSkillName({ workflowName: '123', projectName: null })).toBe('workflow')
  })
})

describe('teamSkillNames', () => {
  it('numera nomes repetidos na ordem recebida', () => {
    const names = teamSkillNames([
      { id: 'a', workflowName: 'Atendimento', projectName: null },
      { id: 'b', workflowName: 'atendimento', projectName: null },
    ])
    expect([...names.values()]).toEqual(['atendimento', 'atendimento-2'])
  })
})

describe('teamSkillFiles', () => {
  it('não gera skill para workflow sem agentes', () => {
    const ws = unwrap(createWorkspace('Vazio', createTestContext()))
    expect(teamSkillFiles(ws, 'vazio')).toBeNull()
  })

  it('gera SKILL.md com o nome pedido, um arquivo por agente e por skill', () => {
    const { ws, skillIds } = buildTeam(
      ['Líder', 'Dev', 'Revisor'],
      [
        [0, 1],
        [0, 2],
      ],
      [{ name: 'Padrão de API', users: [1] }],
    )
    const withFile = unwrap(
      addSkillFile(
        ws,
        skillIds[0] ?? '',
        { path: 'references/rotas.md', content: '# Rotas' },
        createTestContext(),
      ),
    ).workspace
    const files = teamSkillFiles(withFile, 'vendas-atendimento')
    expect(files).not.toBeNull()
    expect(Object.keys(files ?? {}).sort()).toEqual([
      'SKILL.md',
      'agents/dev.md',
      'agents/lider.md',
      'agents/revisor.md',
      'skills/padrao-de-api.md',
      'skills/padrao-de-api/references/rotas.md',
    ])
    const skill = files?.['SKILL.md'] ?? ''
    expect(skill.startsWith('---\nname: vendas-atendimento\ndescription: ')).toBe(true)
    expect(skill).toContain('Assuma o papel de Líder: leia `agents/lider.md`')
    expect(skill).toContain('- `lider` → `dev`, `revisor`')
    expect(skill).toContain('## Painel ao vivo')
    expect(skill).toContain(`\`live_start\` com \`workflowId: "${withFile.id}"\``)
    expect(files?.['agents/dev.md']).toContain('`skills/padrao-de-api.md`')
    expect(files?.['agents/dev.md']).toContain('`skills/padrao-de-api/references/rotas.md`')
    expect(files?.['agents/lider.md']).toContain('## Pode pedir trabalho a')
  })

  it('sem delegação, oferece a escolha do agente e não tem mapa', () => {
    const { ws } = buildTeam(['Redator', 'Tradutor'], [])
    const skill = teamSkillFiles(ws, 'textos')?.['SKILL.md'] ?? ''
    expect(skill).toContain('Escolha pelo pedido do usuário')
    expect(skill).not.toContain('## Como delegar')
  })
})

describe('fitsTeamSkillLimits', () => {
  it('recusa arquivo acima do limite do Claude Code', () => {
    expect(fitsTeamSkillLimits({ 'SKILL.md': 'x'.repeat(TEAM_SKILL_LIMITS.fileBytes + 1) })).toBe(
      false,
    )
    expect(fitsTeamSkillLimits({ 'SKILL.md': 'x' })).toBe(true)
  })

  it('recusa a soma acima do limite por skill', () => {
    const big = 'x'.repeat(TEAM_SKILL_LIMITS.fileBytes)
    expect(fitsTeamSkillLimits({ a: big, b: big, c: big, d: big, e: big })).toBe(false)
  })
})
