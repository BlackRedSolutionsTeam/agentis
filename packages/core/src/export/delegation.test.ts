import { runtimeFiles } from '@agentis/runtime'
import { parse as parseToml } from 'smol-toml'
import { parse as parseYaml } from 'yaml'
import { describe, expect, it } from 'vitest'
import { createTestContext } from '../ops/testContext'
import { EXPORT_TARGET_IDS, type ExportTargetId, type Workspace } from '../types'
import { addSkill, connect } from '../workspaceOps'
import { buildExportBundle } from './buildExport'
import {
  addedWorkspace,
  buildDelegationChain,
  buildExampleTeam,
  EXPORT_CONTEXT,
  patchAgent,
  unwrap,
  withOptions,
} from './exportFixtures'
import type { ExportBundle, ExportWarning } from './types'

function build(workspace: Workspace, targets: readonly ExportTargetId[]): ExportBundle {
  return unwrap(buildExportBundle(workspace, targets, EXPORT_CONTEXT))
}

function fileOf(bundle: ExportBundle, path: string): string {
  const file = bundle.files.find((item) => item.path === path)
  if (!file) throw new Error(`Arquivo ausente: ${path}`)
  return file.content
}

function frontmatterOf(text: string): Record<string, unknown> {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (!match) throw new Error('Sem frontmatter')
  return parseYaml(match[1] ?? '') as Record<string, unknown>
}

function warningsOf(bundle: ExportBundle, code: ExportWarning['code']): ExportWarning[] {
  return bundle.warnings.filter((warning) => warning.code === code)
}

function codexInstructions(bundle: ExportBundle, slug: string): string {
  const value = parseToml(fileOf(bundle, `.codex/agents/${slug}.toml`))['developer_instructions']
  if (typeof value !== 'string') throw new Error('developer_instructions ausente')
  return value
}

const AGENT_SLUGS = ['analista-de-testes', 'coordenador', 'redator-tecnico', 'revisor-de-codigo']

describe('despacho central nos quatro destinos', () => {
  const example = buildExampleTeam({ board: true })
  const bundle = build(example, EXPORT_TARGET_IDS)
  const paths = bundle.files.map((file) => file.path)

  it('exporta todos os agentes, a raiz inclusive, nos quatro destinos', () => {
    for (const slug of AGENT_SLUGS) {
      expect(paths).toContain(`.claude/agents/${slug}.md`)
      expect(paths).toContain(`.codex/agents/${slug}.toml`)
      expect(paths).toContain(`.cursor/agents/${slug}.md`)
      expect(paths).toContain(`.gemini/agents/${slug}.md`)
    }
  })

  it('gera a skill de entrada idêntica em .claude/skills e .agents/skills', () => {
    const claude = fileOf(bundle, '.claude/skills/agentis-coordenador/SKILL.md')
    expect(fileOf(bundle, '.agents/skills/agentis-coordenador/SKILL.md')).toBe(claude)
    expect(frontmatterOf(claude)['name']).toBe('agentis-coordenador')
    expect(claude).toContain('## Despacho central (Agentis)')
    expect(claude).toContain('## Quadro de coordenação (Agentis)')
    expect(claude).toContain('## Instruções de Coordenador')
    expect(claude).not.toContain('Nesta ferramenta')
  })

  it('não gera aviso de limite nem de adaptação', () => {
    const codes = bundle.warnings.map((warning) => warning.code)
    expect(codes).not.toContain('delegation-cut')
    expect(codes).not.toContain('path-conflict' as never)
    expect(JSON.stringify(bundle.warnings)).not.toContain('Delegação aproximada')
  })

  it('o mapa da skill de entrada mostra só o que a raiz alcança', () => {
    const text = fileOf(bundle, '.agents/skills/agentis-coordenador/SKILL.md')
    expect(text).toContain('- coordenador (Coordenador) → revisor-de-codigo, redator-tecnico')
    expect(text).toContain('- revisor-de-codigo (Revisor de Código) → analista-de-testes')
    expect(text).toContain('- analista-de-testes (Analista de Testes) → ninguém')
  })

  it('o CLAUDE.md, o AGENTS.md e o GEMINI.md trazem "Como usar este time"', () => {
    for (const path of ['CLAUDE.md', 'AGENTS.md', 'GEMINI.md']) {
      const text = fileOf(bundle, path)
      expect(text).toContain('## Como usar este time')
      expect(text).toContain('skill `agentis-coordenador`')
      expect(text).toContain('Delegação: despacho central.')
    }
    expect(fileOf(bundle, 'AGENTS.md').match(/## Como usar este time/g)).toHaveLength(1)
  })

  it('mesma entrada gera os mesmos bytes, com a ordem dos destinos invertida', () => {
    expect(build(example, [...EXPORT_TARGET_IDS].reverse()).files).toEqual(bundle.files)
  })
})

describe('claude-code', () => {
  const bundle = build(buildExampleTeam({ board: true }), ['claude-code'])

  it('a raiz não leva disallowedTools e ganha o Despacho central e o pedido de delegação', () => {
    const text = fileOf(bundle, '.claude/agents/coordenador.md')
    expect(frontmatterOf(text)).not.toHaveProperty('disallowedTools')
    expect(text).toContain('## Despacho central (Agentis)')
    expect(text).toContain('## Pedido de delegação (Agentis)')
    expect(text.indexOf('## Despacho central')).toBeLessThan(text.indexOf('## Quadro'))
  })

  it('todo agente que não é raiz leva disallowedTools: Agent', () => {
    for (const slug of ['analista-de-testes', 'redator-tecnico', 'revisor-de-codigo']) {
      expect(frontmatterOf(fileOf(bundle, `.claude/agents/${slug}.md`))['disallowedTools']).toBe(
        'Agent',
      )
    }
  })

  it('coloca disallowedTools depois de model, quando não há tools', () => {
    const text = fileOf(bundle, '.claude/agents/revisor-de-codigo.md')
    expect(Object.keys(frontmatterOf(text))).toEqual([
      'name',
      'description',
      'model',
      'disallowedTools',
      'color',
      'skills',
    ])
  })

  it('quem delega e não é raiz recebe o pedido de delegação, sem o Despacho central', () => {
    const text = fileOf(bundle, '.claude/agents/revisor-de-codigo.md')
    expect(text).toContain('## Pedido de delegação (Agentis)')
    expect(text).toContain('"para": "analista-de-testes"')
    expect(text).not.toContain('## Despacho central')
    expect(fileOf(bundle, '.claude/agents/redator-tecnico.md')).not.toContain(
      '## Pedido de delegação',
    )
  })

  it('a linha de garantia do Claude fecha a seção do quadro', () => {
    expect(fileOf(bundle, '.claude/agents/redator-tecnico.md')).toContain(
      'o bloqueio antes de editar é automático (gancho)',
    )
  })

  it('com tools preenchido a raiz ganha Agent(...), o quadro e o aviso tools-extended', () => {
    let ws = buildExampleTeam({ board: true })
    ws = patchAgent(ws, 0, { tools: ['Read'] })
    ws = patchAgent(ws, 1, { tools: ['Read', 'Edit'] })
    const result = build(ws, ['claude-code'])
    const root = frontmatterOf(fileOf(result, '.claude/agents/coordenador.md'))
    expect(root['tools']).toBe(
      'Read, Agent(revisor-de-codigo, redator-tecnico, analista-de-testes), mcp__agentis-bus__*',
    )
    const reviewer = frontmatterOf(fileOf(result, '.claude/agents/revisor-de-codigo.md'))
    expect(reviewer['tools']).toBe('Read, Edit, mcp__agentis-bus__*')
    expect(warningsOf(result, 'tools-extended')).toHaveLength(2)
  })

  it('no modo sessões novas quem delega ganha Bash', () => {
    let ws = withOptions(buildExampleTeam({ board: false }), { delegationMode: 'sessions' })
    ws = patchAgent(ws, 0, { tools: ['Read'] })
    const result = build(ws, ['claude-code'])
    expect(frontmatterOf(fileOf(result, '.claude/agents/coordenador.md'))['tools']).toBe(
      'Read, Bash',
    )
  })

  it('não repete Agent nem Task já presentes na raiz', () => {
    const ws = patchAgent(buildExampleTeam(), 0, { tools: ['Read', 'Task(revisor-de-codigo)'] })
    const text = fileOf(build(ws, ['claude-code']), '.claude/agents/coordenador.md')
    expect(frontmatterOf(text)['tools']).toBe('Read, Task(revisor-de-codigo)')
  })

  it('acrescenta o papel e as delegações ao CLAUDE.md', () => {
    const text = fileOf(bundle, 'CLAUDE.md')
    expect(text).toContain('  - Papel: Orquestrador')
    expect(text).toContain('  - Delega para: `revisor-de-codigo`, `redator-tecnico`')
  })
})

describe('codex, cursor e gemini', () => {
  const bundle = build(buildExampleTeam({ board: true }), ['codex', 'cursor', 'gemini-cli'])

  it('a raiz sai como arquivo em todos, com o pedido de delegação', () => {
    expect(codexInstructions(bundle, 'coordenador')).toContain('## Pedido de delegação (Agentis)')
    expect(fileOf(bundle, '.cursor/agents/coordenador.md')).toContain('## Pedido de delegação')
    const gemini = fileOf(bundle, '.gemini/agents/coordenador.md')
    expect(gemini).toContain('## Pedido de delegação')
    expect(frontmatterOf(gemini)['kind']).toBe('local')
  })

  it('não promove o orquestrador a sessão principal nem incorpora procedimentos', () => {
    const text = fileOf(bundle, 'GEMINI.md')
    expect(text).not.toContain('Sessão principal:')
    expect(text).not.toContain('(sessão principal)')
    expect(fileOf(bundle, '.gemini/agents/revisor-de-codigo.md')).not.toContain(
      'Procedimentos incorporados',
    )
  })

  it('cada ferramenta tem a própria linha de garantia', () => {
    expect(codexInstructions(bundle, 'redator-tecnico')).toContain('apply_patch')
    expect(fileOf(bundle, '.cursor/agents/redator-tecnico.md')).toContain(
      'o quadro é por protocolo',
    )
    expect(fileOf(bundle, '.gemini/agents/redator-tecnico.md')).toContain(
      'o quadro é por protocolo',
    )
  })

  it('avisa que o quadro do Cursor e do Gemini é só protocolo', () => {
    expect(warningsOf(bundle, 'board-protocol-only').map((warning) => warning.target)).toEqual([
      'cursor',
      'gemini-cli',
    ])
  })
})

describe('cadeia funda e ciclo', () => {
  it('uma cadeia de 6 níveis exporta sem aviso de limite em nenhum destino', () => {
    const chain = withOptions(buildDelegationChain(6, { board: true }), { maxDepth: 6 })
    const bundle = build(chain, EXPORT_TARGET_IDS)
    expect(warningsOf(bundle, 'delegation-cut')).toEqual([])
    expect(bundle.warnings.map((warning) => warning.code)).not.toContain('workspace-issue')
  })

  it('um ciclo exporta, com a raiz sendo o primeiro membro', () => {
    const bundle = build(buildDelegationChain(3, { cycle: true }), EXPORT_TARGET_IDS)
    expect(warningsOf(bundle, 'delegation-cut')).toEqual([])
    const entry = fileOf(bundle, '.agents/skills/agentis-agente-1/SKILL.md')
    expect(entry).toContain('Ciclo: `agente-1`, `agente-2`, `agente-3` delegam entre si.')
    expect(frontmatterOf(fileOf(bundle, '.claude/agents/agente-2.md'))['disallowedTools']).toBe(
      'Agent',
    )
  })

  it('avisa delegation-cut só quando a cadeia passa da profundidade escolhida', () => {
    const chain = buildDelegationChain(4)
    expect(warningsOf(build(chain, ['claude-code']), 'delegation-cut')).toEqual([])
    const cut = withOptions(chain, { maxDepth: 3 })
    const [warning, ...rest] = warningsOf(build(cut, ['claude-code']), 'delegation-cut')
    expect(rest).toEqual([])
    expect(warning?.message).toBe(
      'Esta cadeia tem 4 agentes, mas o máximo é 3: o pedido ao Agente 4 não será feito. Aumente a profundidade ou encurte a cadeia.',
    )
  })
})

describe('sessões novas (modo B)', () => {
  const ws = withOptions(buildExampleTeam({ board: true }), {
    delegationMode: 'sessions',
    sessionTimeoutMinutes: 20,
  })
  const bundle = build(ws, EXPORT_TARGET_IDS)

  it('troca o protocolo nos agentes e na skill de entrada', () => {
    const entry = fileOf(bundle, '.agents/skills/agentis-coordenador/SKILL.md')
    expect(entry).toContain('## Delegação por sessão nova (Agentis)')
    expect(entry).not.toContain('## Despacho central')
    expect(entry).toContain('até 20 min')
    const reviewer = fileOf(bundle, '.claude/agents/revisor-de-codigo.md')
    expect(reviewer).toContain('## Delegação por sessão nova (Agentis)')
    expect(reviewer).not.toContain('## Pedido de delegação')
    expect(fileOf(bundle, 'AGENTS.md')).toContain('Delegação: sessões novas.')
  })

  it('gera uma persona por agente', () => {
    for (const slug of AGENT_SLUGS) {
      expect(fileOf(bundle, `.agentis/agentes/${slug}.md`)).toContain(`(${slug})`)
    }
    expect(fileOf(bundle, '.agentis/agentes/revisor-de-codigo.md')).toContain(
      '`.agents/skills/revisao/SKILL.md`',
    )
    expect(bundle.files.some((file) => file.path.startsWith('.agentis/agentes/'))).toBe(true)
  })

  it('avisa sessions-tool para Cursor e Gemini', () => {
    expect(warningsOf(bundle, 'sessions-tool').map((warning) => warning.target)).toEqual([
      'cursor',
      'gemini-cli',
    ])
    expect(warningsOf(build(ws, ['claude-code', 'codex']), 'sessions-tool')).toEqual([])
  })

  it('o modo central não gera personas', () => {
    const central = build(buildExampleTeam({ board: true }), ['claude-code'])
    expect(central.files.some((file) => file.path.startsWith('.agentis/agentes/'))).toBe(false)
  })
})

describe('arquivos do runtime e do agentis.json', () => {
  it('traz exatamente os arquivos de runtimeFiles', () => {
    const bundle = build(buildExampleTeam({ board: true }), ['claude-code', 'codex'])
    const expected = runtimeFiles({ board: true, sessions: false, tools: ['claude', 'codex'] })
    for (const file of expected) expect(fileOf(bundle, file.path)).toBe(file.content)
  })

  it('o agentis.json segue o contrato e a ordem das chaves', () => {
    const bundle = build(buildExampleTeam({ board: true }), EXPORT_TARGET_IDS)
    const config = JSON.parse(fileOf(bundle, '.agentis/agentis.json')) as Record<string, unknown>
    expect(Object.keys(config)).toEqual([
      'versao',
      'runtime',
      'workspace',
      'geradoPor',
      'modo',
      'quadro',
      'destinos',
      'ferramentaPadrao',
      'raizes',
      'agentes',
      'limites',
      'sessoes',
    ])
    expect(config).toMatchObject({
      workspace: 'time-exemplo',
      geradoPor: 'Agentis 0.1.0',
      modo: 'despacho-central',
      destinos: ['claude', 'codex', 'cursor', 'gemini'],
      ferramentaPadrao: 'claude',
      raizes: ['coordenador'],
    })
  })

  it('sem delegação e quadro ligado: runtime e quadro, sem skill de entrada nem protocolo de delegação', () => {
    const ws = withOptions(buildExampleTeam(), { board: true })
    const solo = { ...ws, delegations: [] }
    const bundle = build(solo, ['claude-code'])
    expect(bundle.files.some((file) => file.path.includes('agentis-coordenador'))).toBe(false)
    expect(fileOf(bundle, '.claude/agents/coordenador.md')).toContain('## Quadro de coordenação')
    expect(fileOf(bundle, '.claude/agents/coordenador.md')).not.toContain('Pedido de delegação')
    expect(frontmatterOf(fileOf(bundle, '.claude/agents/coordenador.md'))).not.toHaveProperty(
      'disallowedTools',
    )
    expect(fileOf(bundle, '.agentis/agentis.json')).toContain('"raizes": []')
  })

  it('quadro desligado com delegação mantém o runtime e tira o protocolo do quadro', () => {
    const bundle = build(buildExampleTeam({ board: false }), ['claude-code'])
    expect(fileOf(bundle, '.agentis/agentis.json')).toContain('"quadro": false')
    expect(fileOf(bundle, '.claude/agents/coordenador.md')).not.toContain('## Quadro')
    expect(fileOf(bundle, '.claude/skills/agentis-coordenador/SKILL.md')).not.toContain('## Quadro')
  })

  it('renomeia a skill do usuário com o prefixo agentis- reservado', () => {
    const ctx = createTestContext()
    const base = buildExampleTeam()
    const added = unwrap(
      addSkill(base, { name: 'Agentis x', description: 'd', instructions: 'i' }, ctx),
    )
    const agentId = base.agents[1]?.id ?? ''
    const ws = addedWorkspace(connect(added.workspace, agentId, added.item.id, ctx))
    const bundle = build(ws, ['claude-code'])
    expect(bundle.files.some((file) => file.path === '.claude/skills/app-agentis-x/SKILL.md')).toBe(
      true,
    )
    expect(warningsOf(bundle, 'slug-renamed')).toHaveLength(1)
  })
})
