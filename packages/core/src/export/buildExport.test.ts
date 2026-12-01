import { describe, expect, it } from 'vitest'
import { createTestContext } from '../ops/testContext'
import { EXPORT_TARGET_IDS, type ExportTargetId, type Workspace } from '../types'
import { addAgent, addSkill, addSkillFile, createWorkspace } from '../workspaceOps'
import { buildExportBundle } from './buildExport'
import {
  addedWorkspace,
  buildTwoAgentsThreeSkills,
  EXPORT_CONTEXT,
  patchAgent,
  patchSkill,
  unwrap,
  withOptions,
} from './exportFixtures'
import golden from './fixtures/golden-sem-delegacao.json'
import type { ExportBundle } from './types'

function build(workspace: Workspace, targets: readonly ExportTargetId[]): ExportBundle {
  return unwrap(buildExportBundle(workspace, targets, EXPORT_CONTEXT))
}

function paths(bundle: ExportBundle): string[] {
  return bundle.files.map((file) => file.path)
}

describe('buildExportBundle', () => {
  const workspace = buildTwoAgentsThreeSkills()

  it('exporta só o Claude Code com README e .agent', () => {
    expect(paths(build(workspace, ['claude-code']))).toEqual([
      '.agentis/LEIA-ME.md',
      '.agentis/time-de-api.agent',
      '.claude/agents/dev-api.md',
      '.claude/agents/revisor-de-codigo.md',
      '.claude/skills/guia-de-estilo/SKILL.md',
      '.claude/skills/padrao-de-api/SKILL.md',
      '.claude/skills/padrao-de-api/references/endpoints.md',
      '.claude/skills/padrao-de-api/scripts/check.sh',
      '.claude/skills/tratamento-de-erros/SKILL.md',
      'CLAUDE.md',
    ])
  })

  it('gera o conteúdo compartilhado uma vez com os quatro destinos', () => {
    const bundle = build(workspace, EXPORT_TARGET_IDS)
    const all = paths(bundle)
    expect(new Set(all).size).toBe(all.length)
    expect(all.filter((path) => path.startsWith('.agents/skills/'))).toHaveLength(5)
    expect(all.filter((path) => path === 'AGENTS.md')).toHaveLength(1)
    expect(bundle.targets).toEqual(EXPORT_TARGET_IDS)
  })

  it('une Codex e Cursor no mesmo AGENTS.md', () => {
    const both = build(workspace, ['codex', 'cursor'])
    const codex = build(workspace, ['codex'])
    const agentsMd = (bundle: ExportBundle) => bundle.files.find((f) => f.path === 'AGENTS.md')
    expect(agentsMd(both)?.content).toBe(agentsMd(codex)?.content)
  })

  it('ordena os arquivos por caminho', () => {
    const all = paths(build(workspace, EXPORT_TARGET_IDS))
    expect(all).toEqual([...all].sort())
  })

  it('é determinístico e só muda as datas entre exportações', () => {
    const first = build(workspace, EXPORT_TARGET_IDS)
    const second = build(workspace, [...EXPORT_TARGET_IDS].reverse())
    expect(second.files).toEqual(first.files)

    const later = unwrap(
      buildExportBundle(workspace, EXPORT_TARGET_IDS, {
        ...EXPORT_CONTEXT,
        exportedAt: '2026-12-25T10:00:00.000Z',
      }),
    )
    const changed = later.files.filter(
      (file, index) => file.content !== first.files[index]?.content,
    )
    expect(changed.map((file) => file.path)).toEqual([
      '.agentis/LEIA-ME.md',
      '.agentis/time-de-api.agent',
    ])
  })

  it('descreve no LEIA-ME os destinos, a mesclagem e como reimportar', () => {
    const readme = build(workspace, ['codex', 'gemini-cli']).files.find(
      (file) => file.path === '.agentis/LEIA-ME.md',
    )?.content
    expect(readme).toContain(
      '| Codex + AGENTS.md | AGENTS.md, .codex/agents/*.toml, .agents/skills |',
    )
    expect(readme).toContain('| Gemini CLI | GEMINI.md, .gemini/agents, .agents/skills |')
    expect(readme).not.toContain('| Claude Code |')
    expect(readme).toContain('Mescle à mão')
    expect(readme).toContain('`<!-- agentis:begin -->` e `<!-- agentis:end -->`')
    expect(readme).toContain('Importe `.agentis/time-de-api.agent`')
  })

  it('avisa que as skills existem em duas pastas quando há Claude Code e outro destino', () => {
    const readme = (targets: readonly ExportTargetId[]) =>
      build(workspace, targets).files.find((file) => file.path === '.agentis/LEIA-ME.md')?.content
    expect(readme(['claude-code', 'cursor'])).toContain('.claude/skills')
    expect(readme(['claude-code', 'cursor'])).toContain('mesmo conteúdo')
    expect(readme(['claude-code'])).not.toContain('mesmo conteúdo')
  })

  it('avisa sobre modelo compartilhado e ferramentas só do Claude Code', () => {
    const bundle = build(workspace, ['claude-code', 'codex'])
    expect(bundle.warnings.map((warning) => warning.code)).toEqual([
      'model-shared',
      'tools-claude-only',
    ])
    const single = build(workspace, ['codex'])
    expect(single.warnings.map((warning) => warning.code)).toEqual([
      'model-shared',
      'tools-claude-only',
    ])
    expect(build(workspace, ['claude-code']).warnings).toEqual([])
  })

  it('repassa avisos de validação, como skill sem agente', () => {
    const ctx = createTestContext()
    const orphan = addedWorkspace(
      addSkill(workspace, { name: 'Sozinha', description: 'd', instructions: 'i' }, ctx),
    )
    const warnings = build(orphan, ['claude-code']).warnings
    expect(warnings.some((warning) => warning.code === 'workspace-issue')).toBe(true)
  })

  it('avisa quando o AGENTS.md passa de 32 KiB no Codex', () => {
    const ctx = createTestContext()
    let ws = withOptions(unwrap(createWorkspace('Grande', ctx)), { board: false })
    for (let i = 0; i < 40; i += 1) {
      ws = addedWorkspace(
        addAgent(
          ws,
          { name: `Agente ${i}`, description: 'x'.repeat(1000), instructions: 'ok' },
          ctx,
        ),
      )
    }
    const codex = build(ws, ['codex']).warnings.filter((warning) => warning.code === 'size-limit')
    expect(codex.map((warning) => warning.path)).toEqual(['AGENTS.md'])
    expect(build(ws, ['cursor']).warnings).toEqual([])
  })

  it('resolve slugs duplicados e reservados com aviso', () => {
    const duplicated: Workspace = {
      ...workspace,
      agents: workspace.agents.map((agent) => ({ ...agent, slug: 'dev-api' })),
    }
    const ws = patchSkill(duplicated, 0, { slug: 'synced' })
    const bundle = build(ws, ['claude-code'])
    expect(paths(bundle)).toContain('.claude/agents/dev-api-2.md')
    expect(paths(bundle)).toContain('.claude/skills/app-synced/SKILL.md')
    expect(bundle.warnings.filter((warning) => warning.code === 'slug-renamed')).toHaveLength(2)
  })

  it('ignora arquivo de apoio com caminho inválido e avisa', () => {
    const skill = workspace.skills[0]
    if (!skill) throw new Error('Skill ausente')
    const broken: Workspace = {
      ...workspace,
      skills: workspace.skills.map((item) =>
        item.id === skill.id
          ? {
              ...item,
              files: [
                ...item.files,
                { id: 'x1', path: '../fora.md', content: 'x' },
                { id: 'x2', path: '/abs.md', content: 'x' },
                { id: 'x3', path: 'REFERENCES/endpoints.md', content: 'x' },
              ],
            }
          : item,
      ),
    }
    const bundle = build(broken, ['claude-code'])
    expect(paths(bundle).some((path) => path.includes('..'))).toBe(false)
    expect(bundle.warnings.filter((warning) => warning.code === 'file-skipped')).toHaveLength(3)
  })

  it('inclui no zip o .agent que reimporta o mesmo workspace', async () => {
    const { parseAgentFile } = await import('../agent-file/parseAgentFile')
    const bundle = build(workspace, ['claude-code'])
    const text = bundle.files.find((file) => file.path === bundle.agentFilePath)?.content ?? ''
    const parsed = parseAgentFile(text)
    expect(parsed.ok && parsed.workspace).toEqual(workspace)
  })
})

describe('buildExportBundle bloqueios', () => {
  it('recusa quando nenhum destino foi escolhido', () => {
    const result = buildExportBundle(buildTwoAgentsThreeSkills(), [], EXPORT_CONTEXT)
    expect(result).toMatchObject({ ok: false, error: { code: 'no-targets' } })
  })

  it('recusa workspace vazio', () => {
    const ws = unwrap(createWorkspace('Vazio', createTestContext()))
    const result = buildExportBundle(ws, ['claude-code'], EXPORT_CONTEXT)
    expect(result).toMatchObject({ ok: false, error: { code: 'blocked' } })
    if (!result.ok && result.error.code === 'blocked') {
      expect(result.error.issues.map((issue) => issue.code)).toEqual(['workspace-empty'])
    }
  })

  it('recusa agente e skill sem descrição ou instruções', () => {
    const ctx = createTestContext()
    let ws = unwrap(createWorkspace('Rascunho', ctx))
    ws = addedWorkspace(addAgent(ws, { name: 'A' }, ctx))
    ws = addedWorkspace(addSkill(ws, { name: 'S' }, ctx))
    const result = buildExportBundle(ws, ['codex'], EXPORT_CONTEXT)
    expect(result.ok).toBe(false)
    if (!result.ok && result.error.code === 'blocked') {
      expect(result.error.issues.map((issue) => issue.code).sort()).toEqual([
        'description-missing',
        'description-missing',
        'instructions-missing',
        'instructions-missing',
      ])
    }
  })

  it('exporta agente sem skill', () => {
    const ctx = createTestContext()
    let ws = withOptions(unwrap(createWorkspace('Solo', ctx)), { board: false })
    ws = addedWorkspace(addAgent(ws, { name: 'Solo', description: 'd', instructions: 'i' }, ctx))
    expect(paths(build(ws, ['gemini-cli']))).toEqual([
      '.agentis/LEIA-ME.md',
      '.agentis/solo.agent',
      '.gemini/agents/solo.md',
      'GEMINI.md',
    ])
  })

  it('exporta skill compartilhada por dois agentes uma única vez', () => {
    const bundle = build(buildTwoAgentsThreeSkills(), ['codex'])
    expect(paths(bundle).filter((path) => path.includes('tratamento-de-erros'))).toEqual([
      '.agents/skills/tratamento-de-erros/SKILL.md',
    ])
    const agents = bundle.files.filter((file) => file.path.startsWith('.codex/agents/'))
    expect(agents.every((file) => file.content.includes('$tratamento-de-erros'))).toBe(true)
  })

  it('mantém caracteres especiais do nome e dos textos', () => {
    const ctx = createTestContext()
    let ws = unwrap(createWorkspace('Ação & "Cia": 100%', ctx))
    ws = addedWorkspace(
      addAgent(
        ws,
        { name: 'Çãõ: Agente "1"', description: 'Olá, mundo: sim', instructions: 'Texto 🚀' },
        ctx,
      ),
    )
    const added = unwrap(addSkill(ws, { name: 'Ñandú', description: 'd', instructions: 'i' }, ctx))
    ws = addedWorkspace(
      addSkillFile(added.workspace, added.item.id, { path: 'notas.md', content: 'ç' }, ctx),
    )
    const bundle = build(ws, ['claude-code'])
    expect(paths(bundle)).toContain('.claude/agents/cao-agente-1.md')
    expect(paths(bundle)).toContain('.claude/skills/nandu/notas.md')
    expect(bundle.agentFilePath).toBe('.agentis/acao-cia-100.agent')
  })
})

describe('buildExportBundle, modelo, caminhos e nomes', () => {
  const workspace = buildTwoAgentsThreeSkills()

  it('o aviso de modelo nomeia os destinos afetados', () => {
    const alias = build(workspace, ['claude-code', 'codex', 'cursor'])
    const message = alias.warnings.find((warning) => warning.code === 'model-shared')?.message
    expect(message).toContain('"sonnet"')
    expect(message).toContain('é do Claude')
    expect(message).toContain('Codex + AGENTS.md e Cursor')
    expect(message).not.toContain('Claude Code')

    const custom = patchAgent(workspace, 0, { model: 'gpt-5' })
    const shared = build(custom, ['codex', 'gemini-cli']).warnings.find(
      (warning) => warning.code === 'model-shared',
    )?.message
    expect(shared).toContain('"gpt-5"')
    expect(shared).toContain('Codex + AGENTS.md e Gemini CLI')
  })

  it('não exporta modelo inherit para o Codex e não avisa', () => {
    const inherit = patchAgent(workspace, 0, { model: 'inherit' })
    const bundle = build(inherit, ['codex'])
    const toml = bundle.files.find((file) => file.path === '.codex/agents/dev-api.toml')
    expect(toml?.content).not.toContain('model')
    expect(bundle.warnings.some((warning) => warning.code === 'model-shared')).toBe(false)
  })

  it('exporta com arquivo de apoio terminado em ponto pulando o arquivo com aviso', () => {
    const broken = {
      ...workspace,
      skills: workspace.skills.map((skill, index) =>
        index === 0
          ? { ...skill, files: [...skill.files, { id: 'f-dot', path: 'notes.', content: 'x' }] }
          : skill,
      ),
    }
    const bundle = build(broken, ['claude-code'])
    expect(paths(bundle).some((path) => path.endsWith('notes.'))).toBe(false)
    expect(bundle.warnings.some((warning) => warning.code === 'file-skipped')).toBe(true)
  })

  it('não deixa o nome do workspace virar nome de dispositivo do Windows no .agent', () => {
    for (const name of ['con', 'NUL', 'aux']) {
      const renamed = { ...workspace, name }
      const bundle = build(renamed, ['claude-code'])
      expect(bundle.agentFilePath).toBe(`.agentis/app-${name.toLowerCase()}.agent`)
      expect(paths(bundle)).toContain(bundle.agentFilePath)
    }
  })

  it('aceita o maior caminho que o domínio permite para um arquivo de apoio', () => {
    const slug = 'a'.repeat(64)
    const segment = 'b'.repeat(64)
    const path = `${segment}/${segment}/${'c'.repeat(64)}`
    const long = {
      ...workspace,
      skills: workspace.skills.map((skill, index) =>
        index === 0 ? { ...skill, slug, files: [{ id: 'f-long', path, content: 'x' }] } : skill,
      ),
    }
    const bundle = build(long, ['claude-code'])
    expect(paths(bundle)).toContain(`.claude/skills/${slug}/${path}`)
  })
})

describe('exportação sem delegação e com o quadro desligado', () => {
  const bundle = build(buildTwoAgentsThreeSkills(), EXPORT_TARGET_IDS)
  const agentFile = '.agentis/time-de-api.agent'

  it('gera os mesmos bytes de antes da entrega de delegação e quadro', () => {
    const actual = Object.fromEntries(
      bundle.files
        .filter((file) => file.path !== agentFile)
        .map((file) => [file.path, file.content]),
    )
    const expected = Object.fromEntries(
      Object.entries(golden.files as Record<string, string>).filter(([path]) => path !== agentFile),
    )
    expect(actual).toEqual(expected)
    expect(bundle.warnings).toEqual(golden.warnings)
  })

  it('só o arquivo .agent muda, e vai na versão 4 com as opções', () => {
    const text = bundle.files.find((file) => file.path === agentFile)?.content ?? ''
    const parsed = JSON.parse(text) as { version: number; workspace: { exportOptions: unknown } }
    expect(parsed.version).toBe(4)
    expect(parsed.workspace.exportOptions).toMatchObject({
      board: false,
      delegationMode: 'central',
    })
  })

  it('não gera runtime nem agentis.json', () => {
    expect(bundle.files.some((file) => file.path.startsWith('.agentis/bin'))).toBe(false)
    expect(bundle.files.some((file) => file.path === '.agentis/agentis.json')).toBe(false)
  })
})
