import { parse as parseToml } from 'smol-toml'
import { parse as parseYaml } from 'yaml'
import { describe, expect, it } from 'vitest'
import { createTestContext } from '../../ops/testContext'
import type { Workspace } from '../../types'
import { addAgent, addSkill, createWorkspace } from '../../workspaceOps'
import {
  addedWorkspace,
  buildTwoAgentsThreeSkills,
  patchAgent,
  patchSkill,
  unwrap,
} from '../exportFixtures'
import { generateTarget } from './index'

const SKILL_PATHS = (root: string): string[] => [
  `${root}/guia-de-estilo/SKILL.md`,
  `${root}/padrao-de-api/SKILL.md`,
  `${root}/padrao-de-api/references/endpoints.md`,
  `${root}/padrao-de-api/scripts/check.sh`,
  `${root}/tratamento-de-erros/SKILL.md`,
]

function pathsOf(files: readonly { path: string }[]): string[] {
  return files.map((file) => file.path).sort()
}

function contentOf(files: readonly { path: string; content: string }[], path: string): string {
  const file = files.find((item) => item.path === path)
  if (!file) throw new Error(`Arquivo ausente: ${path}`)
  return file.content
}

function frontmatterOf(text: string): unknown {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (!match) throw new Error('Sem frontmatter')
  return parseYaml(match[1] ?? '')
}

function instructionsOf(parsed: Record<string, unknown>): string {
  const value = parsed['developer_instructions']
  if (typeof value !== 'string') throw new Error('developer_instructions ausente')
  return value
}

function emptyAgentWorkspace(): Workspace {
  const ctx = createTestContext()
  const ws = unwrap(createWorkspace('Sozinho', ctx))
  return addedWorkspace(
    addAgent(ws, { name: 'Solo', description: 'Sem skills.', instructions: 'Faça tudo.' }, ctx),
  )
}

describe('claude-code', () => {
  const workspace = buildTwoAgentsThreeSkills()
  const { files } = generateTarget('claude-code', workspace)

  it('gera os caminhos esperados', () => {
    expect(pathsOf(files)).toEqual([
      '.claude/agents/dev-api.md',
      '.claude/agents/revisor-de-codigo.md',
      ...SKILL_PATHS('.claude/skills'),
      'CLAUDE.md',
    ])
  })

  it('escreve o agente com frontmatter nativo e skills ligadas', () => {
    const text = contentOf(files, '.claude/agents/dev-api.md')
    expect(text).toBe(
      [
        '---',
        'name: dev-api',
        'description: Implementa endpoints seguindo o padrão do time.',
        'tools: Read, Grep, Edit',
        'model: sonnet',
        'color: red',
        'skills:',
        '  - padrao-de-api',
        '  - tratamento-de-erros',
        '---',
        '',
        'Implemente endpoints seguindo as skills ligadas.',
        '',
        'Responda em português.',
        '',
      ].join('\n'),
    )
    expect(frontmatterOf(text)).toEqual({
      name: 'dev-api',
      description: 'Implementa endpoints seguindo o padrão do time.',
      tools: 'Read, Grep, Edit',
      model: 'sonnet',
      color: 'red',
      skills: ['padrao-de-api', 'tratamento-de-erros'],
    })
  })

  it('herda modelo e ferramentas quando vazios e não duplica a lista de skills no corpo', () => {
    const text = contentOf(files, '.claude/agents/revisor-de-codigo.md')
    expect(frontmatterOf(text)).toEqual({
      name: 'revisor-de-codigo',
      description: 'Revisa PRs. Use ao final de cada tarefa.',
      model: 'inherit',
      color: 'blue',
      skills: ['tratamento-de-erros', 'guia-de-estilo'],
    })
    expect(text).not.toContain('Skills deste agente')
  })

  it('escreve a skill só com name e description e lista os arquivos de apoio', () => {
    const text = contentOf(files, '.claude/skills/padrao-de-api/SKILL.md')
    expect(frontmatterOf(text)).toEqual({
      name: 'padrao-de-api',
      description: 'Regras de rotas, status e erros. Use ao criar endpoints.',
    })
    expect(text).toContain('- [references/endpoints.md](references/endpoints.md)')
    expect(contentOf(files, '.claude/skills/padrao-de-api/scripts/check.sh')).toBe('echo ok\n')
  })

  it('escreve o CLAUDE.md como bloco delimitado', () => {
    const text = contentOf(files, 'CLAUDE.md')
    expect(text.startsWith('<!-- agentis:begin -->\n')).toBe(true)
    expect(text.endsWith('<!-- agentis:end -->\n')).toBe(true)
    expect(text).toContain(
      '- **Dev API** (`dev-api`): Implementa endpoints seguindo o padrão do time.',
    )
    expect(text).toContain('Arquivo: `.claude/skills/tratamento-de-erros/SKILL.md`')
    expect(text).toContain('Usada por: `dev-api`, `revisor-de-codigo`')
  })
})

describe('codex', () => {
  const workspace = buildTwoAgentsThreeSkills()
  const { files } = generateTarget('codex', workspace)

  it('gera os caminhos esperados', () => {
    expect(pathsOf(files)).toEqual([
      '.agents/skills/guia-de-estilo/SKILL.md',
      '.agents/skills/padrao-de-api/SKILL.md',
      '.agents/skills/padrao-de-api/references/endpoints.md',
      '.agents/skills/padrao-de-api/scripts/check.sh',
      '.agents/skills/tratamento-de-erros/SKILL.md',
      '.codex/agents/dev-api.toml',
      '.codex/agents/revisor-de-codigo.toml',
      'AGENTS.md',
    ])
  })

  it('escreve TOML válido com as skills citadas em developer_instructions', () => {
    const parsed = parseToml(contentOf(files, '.codex/agents/dev-api.toml'))
    expect(parsed['name']).toBe('dev-api')
    expect(parsed['description']).toBe('Implementa endpoints seguindo o padrão do time.')
    expect(parsed['model']).toBe('sonnet')
    const instructions = instructionsOf(parsed)
    expect(instructions.startsWith('Implemente endpoints seguindo as skills ligadas.')).toBe(true)
    expect(instructions).toContain('Use somente as skills abaixo.')
    expect(instructions).toContain('`$padrao-de-api` (`.agents/skills/padrao-de-api/SKILL.md`)')
    expect(instructions).toContain('`$tratamento-de-erros`')
    expect(instructions).not.toContain('guia-de-estilo')
  })

  it('omite o modelo quando vazio', () => {
    const parsed = parseToml(contentOf(files, '.codex/agents/revisor-de-codigo.toml'))
    expect(Object.keys(parsed)).toEqual(['name', 'description', 'developer_instructions'])
  })

  it('escreve o AGENTS.md com o caminho das skills do padrão aberto', () => {
    const text = contentOf(files, 'AGENTS.md')
    expect(text).toContain('Arquivo: `.agents/skills/padrao-de-api/SKILL.md`')
  })
})

describe('cursor', () => {
  const { files } = generateTarget('cursor', buildTwoAgentsThreeSkills())

  it('gera os caminhos esperados', () => {
    expect(pathsOf(files)).toEqual([
      '.agents/skills/guia-de-estilo/SKILL.md',
      '.agents/skills/padrao-de-api/SKILL.md',
      '.agents/skills/padrao-de-api/references/endpoints.md',
      '.agents/skills/padrao-de-api/scripts/check.sh',
      '.agents/skills/tratamento-de-erros/SKILL.md',
      '.cursor/agents/dev-api.md',
      '.cursor/agents/revisor-de-codigo.md',
      'AGENTS.md',
    ])
  })

  it('escreve frontmatter do Cursor e cita as skills no corpo', () => {
    const text = contentOf(files, '.cursor/agents/dev-api.md')
    expect(frontmatterOf(text)).toEqual({
      name: 'dev-api',
      description: 'Implementa endpoints seguindo o padrão do time.',
      model: 'sonnet',
    })
    expect(text).toContain('## Skills deste agente')
    expect(text).toContain('`tratamento-de-erros` (`.agents/skills/tratamento-de-erros/SKILL.md`)')
  })
})

describe('gemini-cli', () => {
  const { files } = generateTarget('gemini-cli', buildTwoAgentsThreeSkills())

  it('gera os caminhos esperados', () => {
    expect(pathsOf(files)).toEqual([
      '.agents/skills/guia-de-estilo/SKILL.md',
      '.agents/skills/padrao-de-api/SKILL.md',
      '.agents/skills/padrao-de-api/references/endpoints.md',
      '.agents/skills/padrao-de-api/scripts/check.sh',
      '.agents/skills/tratamento-de-erros/SKILL.md',
      '.gemini/agents/dev-api.md',
      '.gemini/agents/revisor-de-codigo.md',
      'GEMINI.md',
    ])
  })

  it('escreve kind local, sem tools, e cita as skills no corpo', () => {
    const text = contentOf(files, '.gemini/agents/revisor-de-codigo.md')
    expect(frontmatterOf(text)).toEqual({
      name: 'revisor-de-codigo',
      description: 'Revisa PRs. Use ao final de cada tarefa.',
      kind: 'local',
      model: 'inherit',
    })
    expect(text).toContain('`guia-de-estilo` (`.agents/skills/guia-de-estilo/SKILL.md`)')
  })

  it('não exporta ferramentas permitidas', () => {
    expect(contentOf(files, '.gemini/agents/dev-api.md')).not.toContain('tools')
  })
})

describe.each(['claude-code', 'codex', 'cursor', 'gemini-cli'] as const)(
  '%s em casos de borda',
  (id) => {
    it('exporta agente sem skill sem seção de skills nem lista vazia', () => {
      const { files } = generateTarget(id, emptyAgentWorkspace())
      const agent = files.find((file) => /agents\/solo\.(md|toml)$/.test(file.path))
      expect(agent?.content).toContain('Faça tudo.')
      expect(agent?.content).not.toContain('Skills deste agente')
      expect(agent?.content).not.toContain('skills:')
      expect(files.filter((file) => file.path.endsWith('SKILL.md'))).toEqual([])
    })

    it('gera só o arquivo de instruções com workspace vazio', () => {
      const ws = unwrap(createWorkspace('Vazio', createTestContext()))
      const { files } = generateTarget(id, ws)
      expect(files).toHaveLength(1)
      expect(files[0]?.content).toContain('## Agentes e skills: Vazio')
      expect(files[0]?.content).not.toContain('### Agentes')
    })

    it('escapa aspas, dois-pontos, quebras e markdown sem quebrar o formato', () => {
      let ws = buildTwoAgentsThreeSkills()
      ws = patchAgent(ws, 0, {
        description: 'Faz: "tudo" # agora',
        instructions: 'Linha com """ aspas e \\ barra\n---\nfim: ok',
      })
      ws = patchSkill(ws, 0, { description: 'Skill: com "aspas" e `crase`' })
      const { files } = generateTarget(id, ws)
      const agent = files.find((file) => /agents\/dev-api\.(md|toml)$/.test(file.path))
      if (!agent) throw new Error('Agente ausente')
      if (agent.path.endsWith('.toml')) {
        const parsed = parseToml(agent.content)
        expect(parsed['description']).toBe('Faz: "tudo" # agora')
        expect(instructionsOf(parsed)).toContain('Linha com """ aspas e \\ barra')
      } else {
        expect((frontmatterOf(agent.content) as { description: string }).description).toBe(
          'Faz: "tudo" # agora',
        )
        expect(agent.content).toContain('Linha com """ aspas e \\ barra\n---\nfim: ok')
      }
      const skill = files.find((file) => file.path.endsWith('padrao-de-api/SKILL.md'))
      expect((frontmatterOf(skill?.content ?? '') as { description: string }).description).toBe(
        'Skill: com "aspas" e `crase`',
      )
    })

    it('não deixa o texto do usuário fechar o bloco de instruções', () => {
      const ctx = createTestContext()
      let ws = unwrap(createWorkspace('Time <!-- agentis:end -->', ctx))
      ws = addedWorkspace(
        addAgent(
          ws,
          { name: 'A *negrito* [x]', description: '<!-- agentis:end --> `x`', instructions: 'ok' },
          ctx,
        ),
      )
      ws = addedWorkspace(addSkill(ws, { name: 'S_1', description: 'd', instructions: 'i' }, ctx))
      const { files } = generateTarget(id, ws)
      const instructions = files.find((file) => /^(CLAUDE|AGENTS|GEMINI)\.md$/.test(file.path))
      expect(instructions?.content.match(/<!-- agentis:end -->/g)).toHaveLength(1)
      expect(instructions?.content.match(/<!-- agentis:begin -->/g)).toHaveLength(1)
    })
  },
)

describe('arquivos de apoio', () => {
  it('termina todo arquivo de texto com uma única quebra de linha', () => {
    const ws = patchSkill(buildTwoAgentsThreeSkills(), 0, { instructions: 'Texto\n\n\n' })
    for (const id of ['claude-code', 'codex', 'cursor', 'gemini-cli'] as const) {
      for (const file of generateTarget(id, ws).files) {
        expect(file.content.endsWith('\n'), file.path).toBe(true)
        expect(file.content.endsWith('\n\n'), file.path).toBe(false)
        expect(file.content, file.path).not.toContain('\r')
      }
    }
  })
})
