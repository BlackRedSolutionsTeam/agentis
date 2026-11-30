import { parse as parseToml } from 'smol-toml'
import { parse as parseYaml } from 'yaml'
import { describe, expect, it } from 'vitest'
import { EXPORT_TARGET_IDS, type ExportTargetId, type Workspace } from '../types'
import { buildExportBundle } from './buildExport'
import { buildDelegationChain, EXPORT_CONTEXT, patchAgent, unwrap } from './exportFixtures'
import { INSTRUCTIONS_END } from './emit/instructionsIndex'
import { prepareExport } from './emit/prepare'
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

describe('claude-code', () => {
  const workspace = patchAgent(buildDelegationChain(4), 0, { tools: ['Read'] })
  const bundle = build(workspace, ['claude-code'])

  it('acrescenta Agent ao fim das ferramentas de quem delega', () => {
    const text = fileOf(bundle, '.claude/agents/agente-1.md')
    expect(frontmatterOf(text)['tools']).toBe('Read, Agent')
  })

  it('mantém a linha tools omitida quando a lista está vazia', () => {
    const text = fileOf(bundle, '.claude/agents/agente-2.md')
    expect(frontmatterOf(text)).not.toHaveProperty('tools')
  })

  it('não repete Agent nem Task já presentes', () => {
    const ws = patchAgent(buildDelegationChain(2), 0, { tools: ['Read', 'Task(agente-2)'] })
    const text = fileOf(build(ws, ['claude-code']), '.claude/agents/agente-1.md')
    expect(frontmatterOf(text)['tools']).toBe('Read, Task(agente-2)')
  })

  it('não mexe nas ferramentas de quem não delega', () => {
    const ws = patchAgent(buildDelegationChain(2), 1, { tools: ['Read'] })
    const text = fileOf(build(ws, ['claude-code']), '.claude/agents/agente-2.md')
    expect(frontmatterOf(text)['tools']).toBe('Read')
  })

  it('lista os destinos diretos no corpo', () => {
    const text = fileOf(bundle, '.claude/agents/agente-1.md')
    expect(text).toContain('## Subagentes que você aciona')
    expect(text).toContain('Use a ferramenta `Agent` para delegar.')
    expect(text).toContain('- `agente-2`: Descrição do agente 2.')
    expect(text).not.toContain('- `agente-3`: Descrição do agente 3.\n\n###')
  })

  it('dá ao orquestrador a instrução de reserva só para a cadeia acima de 3', () => {
    const text = fileOf(bundle, '.claude/agents/agente-1.md')
    expect(text).toContain('### Se um subagente não conseguir acionar outro')
    expect(text).toContain('- `agente-4`: Descrição do agente 4.')
    const short = build(buildDelegationChain(3), ['claude-code'])
    expect(fileOf(short, '.claude/agents/agente-1.md')).not.toContain('Se um subagente não')
  })

  it('acrescenta o papel e as delegações ao CLAUDE.md', () => {
    const text = fileOf(bundle, 'CLAUDE.md')
    expect(text).toContain('  - Papel: Orquestrador')
    expect(text).toContain('  - Delega para: `agente-2`')
    expect(text).toContain('  - Acionado por: `agente-1`')
  })
})

describe('cursor', () => {
  const bundle = build(buildDelegationChain(4), ['cursor'])

  it('manda acionar pela ferramenta Task e mantém o frontmatter', () => {
    const text = fileOf(bundle, '.cursor/agents/agente-1.md')
    expect(text).toContain('Acione cada subagente com a ferramenta `Task`')
    expect(frontmatterOf(text)['name']).toBe('agente-1')
  })

  it('reserva só os agentes acima do segundo nível', () => {
    const text = fileOf(bundle, '.cursor/agents/agente-1.md')
    const fallback = text.slice(text.indexOf('### Se um subagente'))
    expect(fallback).toContain('`agente-3`')
    expect(fallback).toContain('`agente-4`')
    expect(fallback).not.toContain('`agente-2`')
  })
})

describe('codex', () => {
  const bundle = build(buildDelegationChain(4), ['codex'])
  const instructionsOf = (slug: string): string => {
    const parsed = parseToml(fileOf(bundle, `.codex/agents/${slug}.toml`))
    const value = parsed['developer_instructions']
    if (typeof value !== 'string') throw new Error('developer_instructions ausente')
    return value
  }

  it('dá ao orquestrador a lista achatada de todos os descendentes', () => {
    const text = instructionsOf('agente-1')
    expect(text).toContain('## Subagentes que você pode acionar')
    expect(text).toContain('Have `agente-2`')
    for (const slug of ['agente-2', 'agente-3', 'agente-4']) expect(text).toContain(`- \`${slug}\``)
  })

  it('diz a um sub que delega quem continua depois dele', () => {
    const text = instructionsOf('agente-2')
    expect(text).toContain('## Quem continua depois de você')
    expect(text).toContain('Você não aciona subagentes.')
    expect(text).toContain('- `agente-3`')
    expect(text).not.toContain('- `agente-4`')
  })

  it('não muda quem não delega', () => {
    expect(instructionsOf('agente-4')).not.toContain('Quem continua')
  })
})

describe('gemini-cli', () => {
  const ws = buildDelegationChain(4, { skillOnLast: true })
  const bundle = build(ws, ['gemini-cli'])

  it('não exporta o orquestrador como subagente e o promove no GEMINI.md', () => {
    expect(bundle.files.some((file) => file.path === '.gemini/agents/agente-1.md')).toBe(false)
    const text = fileOf(bundle, 'GEMINI.md')
    expect(text).toContain('### Sessão principal: Agente 1 (`agente-1`)')
    expect(text).toContain('(sessão principal)')
    expect(text).toContain('#### Subagentes')
  })

  it('incorpora os procedimentos dos descendentes no sub que delega', () => {
    const text = fileOf(bundle, '.gemini/agents/agente-2.md')
    expect(text).toContain('## Procedimentos incorporados')
    expect(text).toContain('### Agente 3 (`agente-3`)')
    expect(text).toContain('Instruções do agente 4.')
    expect(text).toContain('`skill-final`')
  })

  it('exporta o neto também como arquivo próprio', () => {
    expect(bundle.files.some((file) => file.path === '.gemini/agents/agente-4.md')).toBe(true)
    expect(fileOf(bundle, '.gemini/agents/agente-4.md')).not.toContain('Procedimentos incorporados')
  })

  it('neutraliza marcadores do bloco nas instruções do orquestrador', () => {
    const hostile = patchAgent(buildDelegationChain(2), 0, {
      instructions: 'Antes\n<!-- agentis:end -->\nDepois',
    })
    const text = fileOf(build(hostile, ['gemini-cli']), 'GEMINI.md')
    expect(text.split(INSTRUCTIONS_END)).toHaveLength(2)
    expect(text).toContain('<!-- agentis :end -->')
  })
})

describe('avisos de delegação', () => {
  it('avisa em cada destino quando a cadeia de 4 passa do limite', () => {
    const bundle = build(buildDelegationChain(4), EXPORT_TARGET_IDS)
    const depth = warningsOf(bundle, 'delegation-depth')
    expect(depth.map((warning) => warning.target)).toEqual([
      'claude-code',
      'codex',
      'cursor',
      'gemini-cli',
    ])
    expect(depth[0]?.message).toContain('claude --agent agente-1')
    expect(depth[0]?.message).toContain('agente-1 → agente-2 → agente-3 → agente-4')
  })

  it('com 3 agentes o Claude Code cabe e os outros avisam', () => {
    const depth = warningsOf(build(buildDelegationChain(3), EXPORT_TARGET_IDS), 'delegation-depth')
    expect(depth.map((warning) => warning.target)).toEqual(['codex', 'cursor', 'gemini-cli'])
  })

  it('o aviso do Gemini concorda no singular com um agente além do limite', () => {
    const [warning] = warningsOf(build(buildDelegationChain(3), ['gemini-cli']), 'delegation-depth')
    expect(warning?.message).toContain('`agente-3` saiu como arquivo próprio')
    expect(warning?.message).toContain('foi incorporado')
    expect(warning?.message).toContain('que o aciona')
    expect(warning?.message).not.toContain('saíram')
  })

  it('o aviso do Gemini concorda no plural com mais de um agente além do limite', () => {
    const [warning] = warningsOf(build(buildDelegationChain(4), ['gemini-cli']), 'delegation-depth')
    expect(warning?.message).toContain('`agente-3`, `agente-4` saíram como arquivo próprio')
    expect(warning?.message).toContain('foram incorporados')
  })

  it('com 2 agentes não há aviso de profundidade', () => {
    const bundle = build(buildDelegationChain(2), EXPORT_TARGET_IDS)
    expect(warningsOf(bundle, 'delegation-depth')).toEqual([])
  })

  it('avisa que o Codex não confirma o aninhamento e que o Gemini promoveu o orquestrador', () => {
    const adapted = warningsOf(
      build(buildDelegationChain(2), EXPORT_TARGET_IDS),
      'delegation-adapted',
    )
    expect(adapted.map((warning) => warning.target)).toEqual(['codex', 'gemini-cli'])
    expect(adapted[0]?.message).toContain('não está confirmado')
  })

  it('não repete o aviso de profundidade como aviso genérico do workspace', () => {
    const bundle = build(buildDelegationChain(4), ['claude-code'])
    expect(warningsOf(bundle, 'workspace-issue').some((w) => w.message.includes('A cadeia'))).toBe(
      false,
    )
  })

  it('não gera aviso de delegação sem delegação', () => {
    const bundle = build(buildDelegationChain(1), EXPORT_TARGET_IDS)
    expect(warningsOf(bundle, 'delegation-depth')).toEqual([])
    expect(warningsOf(bundle, 'delegation-adapted')).toEqual([])
  })
})

describe('ciclo na exportação', () => {
  const cyclic = buildDelegationChain(3, { cycle: true })

  it('gera todos os destinos sem laço e de forma determinística', () => {
    const first = build(cyclic, EXPORT_TARGET_IDS)
    const second = build(cyclic, [...EXPORT_TARGET_IDS].reverse())
    expect(second.files).toEqual(first.files)
    expect(first.files.length).toBeGreaterThan(0)
  })

  it('não promove ninguém no Gemini e incorpora os procedimentos em cada agente', () => {
    const bundle = build(cyclic, ['gemini-cli'])
    expect(fileOf(bundle, 'GEMINI.md')).not.toContain('Sessão principal')
    for (const slug of ['agente-1', 'agente-2', 'agente-3']) {
      expect(fileOf(bundle, `.gemini/agents/${slug}.md`)).toContain('## Procedimentos incorporados')
    }
    expect(warningsOf(bundle, 'delegation-adapted').length).toBeGreaterThan(0)
  })

  it('avisa o ciclo como aviso do workspace', () => {
    const bundle = build(cyclic, ['claude-code'])
    expect(
      warningsOf(bundle, 'workspace-issue').some((warning) => warning.message.includes('em ciclo')),
    ).toBe(true)
  })

  it('aciona o ciclo no Claude Code sem listar o próprio agente', () => {
    const text = fileOf(build(cyclic, ['claude-code']), '.claude/agents/agente-1.md')
    expect(text).toContain('- `agente-2`')
    expect(text).not.toContain('- `agente-1`')
  })
})

describe('arquivos compartilhados', () => {
  it('gera o AGENTS.md uma vez quando Codex e Cursor vão juntos, sem conflito', () => {
    const ws = buildDelegationChain(3)
    const both = build(ws, ['codex', 'cursor'])
    expect(both.files.filter((file) => file.path === 'AGENTS.md')).toHaveLength(1)
    expect(fileOf(both, 'AGENTS.md')).toBe(fileOf(build(ws, ['codex']), 'AGENTS.md'))
    expect(fileOf(both, 'AGENTS.md')).toBe(fileOf(build(ws, ['cursor']), 'AGENTS.md'))
  })

  it('acrescenta a seção de delegação ao LEIA-ME só quando há delegação', () => {
    const readme = fileOf(build(buildDelegationChain(2), EXPORT_TARGET_IDS), '.agentis/LEIA-ME.md')
    expect(readme).toContain('## Delegação entre agentes')
    expect(readme).toContain('claude --agent <orquestrador>')
    expect(readme).toContain('não está confirmado')
    expect(fileOf(build(buildDelegationChain(1), ['codex']), '.agentis/LEIA-ME.md')).not.toContain(
      'Delegação entre agentes',
    )
  })
})

describe('prepareExport com delegação', () => {
  it('usa o slug resolvido na exportação também nas delegações', () => {
    const ws = patchAgent(buildDelegationChain(2), 1, { slug: 'synced' })
    const plan = prepareExport(ws)
    const orchestrator = plan.agents[0]
    expect(orchestrator?.delegates).toEqual(['app-synced'])
    expect(plan.agents[1]?.callers).toEqual(['agente-1'])
    expect(plan.delegation.chains).toEqual([{ root: 'agente-1', path: ['agente-1', 'app-synced'] }])
  })

  it('preenche papel, altura e nível', () => {
    const plan = prepareExport(buildDelegationChain(4))
    expect(plan.agents.map((agent) => [agent.role, agent.height, agent.level])).toEqual([
      ['orchestrator', 4, 1],
      ['subagent', 3, 2],
      ['subagent', 2, 3],
      ['subagent', 1, 4],
    ])
    expect(plan.agents[0]?.descendants).toEqual(['agente-2', 'agente-3', 'agente-4'])
  })
})
