import { describe, expect, it } from 'vitest'
import { applyOps } from '../commands/applyOps'
import { opSchema } from '../commands/opSchema'
import type { Workspace } from '../types'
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
  teamSkillStatus,
} from './index'

function apply(ws: Workspace, items: unknown[]): Workspace {
  const result = applyOps(
    ws,
    items.map((item) => opSchema.parse(item)),
  )
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value.workspace
}

function staged(extra: unknown[] = []): Workspace {
  return apply(unwrap(createWorkspace('Revisão', createTestContext())), [
    { op: 'create_agent', ref: 'orq', name: 'Orquestrador', slug: 'orq' },
    { op: 'create_agent', ref: 'a', name: 'Revisor A', slug: 'rev-a', tools: ['Read'] },
    { op: 'create_agent', ref: 'b', name: 'Revisor B', slug: 'rev-b', tools: ['Read'] },
    { op: 'create_agent', ref: 'rel', name: 'Relator', slug: 'relator' },
    { op: 'delegate', from: '$orq', to: '$a', step: 1 },
    { op: 'delegate', from: '$orq', to: '$b', step: 1 },
    { op: 'delegate', from: '$orq', to: '$rel', step: 2 },
    ...extra,
  ])
}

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

describe('teamSkillFiles com plano, parâmetros e bundle', () => {
  it('traz o plano de execução e a regra de paralelismo com maxConcurrency', () => {
    const ws = staged([{ op: 'update_workflow', set: { exportOptions: { maxConcurrency: 4 } } }])
    const skill = teamSkillFiles(ws, 'revisao')?.['SKILL.md'] ?? ''
    expect(skill).toContain('## Plano de execução')
    expect(skill).toContain('- Etapa 1 → `rev-a`, `rev-b`\n- Etapa 2 → `relator` (edita arquivos)')
    expect(skill).toContain('Rode juntos os agentes da mesma etapa, no máximo 4 ao mesmo tempo.')
    expect(skill).toContain(
      'Os que editam arquivos (`orq`, `relator`) continuam rodando um de cada vez.',
    )
  })

  it('manda montar o prompt do sub-agente com uma chamada get_agent_bundle', () => {
    const ws = staged()
    const skill = teamSkillFiles(ws, 'revisao')?.['SKILL.md'] ?? ''
    expect(skill).toContain(
      `UMA chamada \`get_agent_bundle\` do MCP do Agentis com \`{ workflowId: "${ws.id}", agent: "<slug>", runId: "<runId do live_start>" }\``,
    )
    expect(skill).toContain('Sem o MCP do Agentis, use o texto inteiro do arquivo do agente')
  })

  it('o orquestrador relata por todos no painel, em lote e com métricas', () => {
    const skill = teamSkillFiles(staged(), 'revisao')?.['SKILL.md'] ?? ''
    expect(skill).toContain('Você relata por TODOS os sub-agentes que dispara')
    expect(skill).toContain('Depois de CADA arquivo ou item que ler, revisar ou alterar')
    expect(skill).toContain('`live_report_batch`')
    expect(skill).toContain('Progresso aos poucos')
    expect(skill).toContain('`<slug>#2`')
    expect(skill).toContain('`create_skill_download`')
    expect(skill).toContain('`vars` no `get_agent_bundle`')
    expect(skill).toContain('runId: "<runId do live_start>"')
    expect(skill).toContain('`durationMs`, `tokensIn`, `tokensOut` e `toolCalls`')
    expect(skill).toContain('`get_run_report`')
  })

  it('sem delegação não traz plano', () => {
    const { ws } = buildTeam(['Redator'], [])
    expect(teamSkillFiles(ws, 'textos')?.['SKILL.md']).not.toContain('## Plano de execução')
  })

  it('com inputs traz a linha de uso e a lista de parâmetros', () => {
    const ws = staged([
      {
        op: 'update_workflow',
        set: {
          inputs: [
            { name: 'pr', description: 'Número do PR.', required: true, example: '123' },
            { name: 'foco', description: 'Área com mais atenção.', required: false, example: '' },
          ],
        },
      },
    ])
    const skill = teamSkillFiles(ws, 'revisao')?.['SKILL.md'] ?? ''
    expect(skill).toContain('## Parâmetros')
    expect(skill).toContain('Uso: `/agentis:revisao --pr=123 [--foco=<foco>]`')
    expect(skill).toContain('- `pr` (obrigatório): Número do PR. Exemplo: `123`.')
    expect(skill).toContain('- `foco` (opcional): Área com mais atenção.')
    expect(skill).toContain('Pergunte ao usuário só pelo parâmetro obrigatório que faltar.')
  })

  it('sem inputs não traz parâmetros', () => {
    expect(teamSkillFiles(staged(), 'revisao')?.['SKILL.md']).not.toContain('## Parâmetros')
  })

  it('deixa fora do pacote os maiores arquivos de apoio até caber e lista no SKILL.md', () => {
    const big = (size: number) => 'x'.repeat(size)
    const ws = staged([
      {
        op: 'create_skill',
        ref: 'ref',
        name: 'Referência',
        slug: 'referencia',
        files: [
          { path: 'enorme.md', content: big(TEAM_SKILL_LIMITS.fileBytes + 10) },
          { path: 'grande-1.md', content: big(90 * 1024) },
          { path: 'grande-2.md', content: big(95 * 1024) },
          { path: 'grande-3.md', content: big(90 * 1024) },
          { path: 'grande-4.md', content: big(90 * 1024) },
          { path: 'grande-5.md', content: big(90 * 1024) },
          { path: 'pequeno.md', content: 'oi' },
        ],
      },
      { op: 'link_skill', agent: '$a', skill: '$ref' },
    ])
    const files = teamSkillFiles(ws, 'revisao') ?? {}
    expect(fitsTeamSkillLimits(files)).toBe(true)
    expect(files['skills/referencia/enorme.md']).toBeUndefined()
    expect(files['skills/referencia/grande-2.md']).toBeUndefined()
    expect(files['skills/referencia/pequeno.md']).toBe('oi\n')
    const skill = files['SKILL.md'] ?? ''
    expect(skill).toContain('## Arquivos fora do pacote')
    expect(skill).toContain('- `referencia/enorme.md`')
    expect(skill).toContain('- `referencia/grande-2.md` (95 KB)')
    expect(files['agents/rev-a.md']).toContain('`skills/referencia/enorme.md` (fora do pacote)')
    expect(teamSkillStatus(ws, 'revisao')).toEqual({
      published: true,
      reason: null,
      omittedFiles: ['referencia/enorme.md', 'referencia/grande-2.md'],
    })
  })
})

describe('teamSkillStatus', () => {
  it('publica o workflow que cabe, sem arquivos fora', () => {
    expect(teamSkillStatus(staged(), 'revisao')).toEqual({
      published: true,
      reason: null,
      omittedFiles: [],
    })
  })

  it('não publica workflow sem agentes', () => {
    const ws = unwrap(createWorkspace('Vazio', createTestContext()))
    expect(teamSkillStatus(ws, 'vazio')).toMatchObject({ published: false, omittedFiles: [] })
  })

  it('não publica quando nem sem os arquivos de apoio cabe', () => {
    const huge = 'é'.repeat(60_000)
    const ws = staged([{ op: 'update_agent', agent: 'orq', set: { instructions: huge } }])
    const status = teamSkillStatus(ws, 'revisao')
    expect(status.published).toBe(false)
    expect(status.reason).toContain('Mesmo sem os arquivos de apoio')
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
