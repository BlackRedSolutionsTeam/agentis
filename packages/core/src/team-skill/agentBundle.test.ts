import { describe, expect, it } from 'vitest'
import { applyOps } from '../commands/applyOps'
import { opSchema } from '../commands/opSchema'
import type { Workspace } from '../types'
import { createWorkspace } from '../workspaceOps'
import { agentBundle, agentBundleVarsSchema } from './agentBundle'

function build(): Workspace {
  const created = createWorkspace('Revisão')
  if (!created.ok) throw new Error(created.error.message)
  const result = applyOps(
    created.value,
    [
      {
        op: 'create_agent',
        ref: 'rev',
        name: 'Revisor',
        slug: 'revisor',
        description: 'Revisa o PR.',
        instructions: 'Leia o diff inteiro.',
        model: 'sonnet',
        tools: ['Read', 'Grep'],
      },
      {
        op: 'create_skill',
        ref: 'pr',
        name: 'Revisão de PR',
        slug: 'revisao-de-pr',
        description: 'Como revisar.',
        instructions: 'Separe o que bloqueia do que é sugestão.',
        files: [
          { path: 'references/checklist.md', content: '# Checklist\n\n- testes' },
          { path: 'references/estilo.md', content: '# Estilo' },
        ],
      },
      {
        op: 'create_skill',
        ref: 'sec',
        name: 'Segurança',
        slug: 'seguranca',
        description: 'Riscos.',
        instructions: 'Procure segredos.',
        files: [{ path: 'references/checklist.md', content: '# Segredos' }],
      },
      { op: 'link_skill', agent: '$rev', skill: '$pr' },
      { op: 'link_skill', agent: '$rev', skill: '$sec' },
    ].map((item) => opSchema.parse(item)),
  )
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value.workspace
}

describe('agentBundle', () => {
  it('devolve null para agente desconhecido', () => {
    expect(agentBundle(build(), 'ninguem')).toBeNull()
  })

  it('acha o agente pelo id, slug ou nome e traz os campos dele', () => {
    const ws = build()
    const id = ws.agents[0]?.id ?? ''
    const bundle = agentBundle(ws, id)
    expect(bundle?.agent).toEqual({
      slug: 'revisor',
      name: 'Revisor',
      description: 'Revisa o PR.',
      instructions: 'Leia o diff inteiro.',
      model: 'sonnet',
      tools: ['Read', 'Grep'],
      role: 'agent',
    })
    expect(agentBundle(ws, 'revisor')?.agent.slug).toBe('revisor')
    expect(agentBundle(ws, 'Revisor')?.agent.slug).toBe('revisor')
  })

  it('no modo index lista os arquivos sem conteúdo', () => {
    const bundle = agentBundle(build(), 'revisor')
    expect(bundle?.skills.map((skill) => skill.slug)).toEqual(['revisao-de-pr', 'seguranca'])
    expect(bundle?.skills[0]?.files).toEqual([
      { path: 'references/checklist.md', bytes: 22 },
      { path: 'references/estilo.md', bytes: 9 },
    ])
    expect(bundle?.missingFiles).toEqual([])
    expect(bundle?.prompt).toContain('Arquivos de apoio que não vieram neste prompt')
  })

  it('no modo none não lista arquivos', () => {
    const bundle = agentBundle(build(), 'revisor', 'none')
    expect(bundle?.skills.every((skill) => skill.files.length === 0)).toBe(true)
    expect(bundle?.prompt).not.toContain('Arquivos de apoio que não vieram')
  })

  it('no modo all traz o conteúdo de todos os arquivos', () => {
    const bundle = agentBundle(build(), 'revisor', 'all')
    const files = bundle?.skills.flatMap((skill) => skill.files) ?? []
    expect(files.every((file) => file.content !== undefined)).toBe(true)
    expect(bundle?.prompt).toContain('## Arquivo `skills/seguranca/references/checklist.md`')
    expect(bundle?.prompt).toContain('# Segredos')
  })

  it('com lista traz só os pedidos, sem diferenciar maiúsculas, e aponta os que faltam', () => {
    const bundle = agentBundle(build(), 'revisor', [
      'REVISAO-DE-PR/references/Checklist.md',
      'references/estilo.md',
      'nao/existe.md',
    ])
    const [pr, sec] = bundle?.skills ?? []
    expect(pr?.files.map((file) => file.content)).toEqual([
      '# Checklist\n\n- testes\n',
      '# Estilo\n',
    ])
    expect(sec?.files[0]?.content).toBeUndefined()
    expect(bundle?.missingFiles).toEqual(['nao/existe.md'])
  })

  it('caminho sem skill casa em qualquer skill', () => {
    const bundle = agentBundle(build(), 'revisor', ['references/checklist.md'])
    const contents = bundle?.skills.map((skill) => skill.files[0]?.content)
    expect(contents).toEqual(['# Checklist\n\n- testes\n', '# Segredos\n'])
  })

  it('monta o prompt com o agente, as skills inteiras e os arquivos', () => {
    const bundle = agentBundle(build(), 'revisor', ['seguranca/references/checklist.md'])
    const prompt = bundle?.prompt ?? ''
    expect(prompt.startsWith('# Revisor\n')).toBe(true)
    expect(prompt).toContain('Leia o diff inteiro.')
    expect(prompt).toContain('## Arquivo `skills/revisao-de-pr.md`')
    expect(prompt).toContain('Separe o que bloqueia do que é sugestão.')
    expect(prompt).toContain('Procure segredos.')
    expect(prompt).toContain('## Arquivo `skills/seguranca/references/checklist.md`\n\n# Segredos')
    expect(prompt).not.toContain('- testes')
    expect(bundle?.chars).toBe(prompt.length)
  })

  it('com runId acrescenta a seção de progresso ao vivo com o slug do agente', () => {
    const ws = build()
    const agent = ws.agents[0]
    if (agent === undefined) throw new Error('sem agente')
    const plain = agentBundle(ws, agent.id)
    expect(plain?.prompt).not.toContain('Progresso ao vivo')
    const live = agentBundle(ws, agent.id, 'index', { runId: 'run-42' })
    expect(live?.prompt).toContain('## Progresso ao vivo')
    expect(live?.prompt).toContain('runId: "run-42"')
    expect(live?.prompt).toContain(`agent: "${agent.slug}"`)
    expect(live?.prompt).toContain('Depois de CADA arquivo ou item')
    expect(live?.chars).toBe(live?.prompt.length)
  })

  it('com vars troca os placeholders no prompt e lista o que sobrou', () => {
    const base = build()
    const ws: Workspace = {
      ...base,
      agents: base.agents.map((agent) => ({
        ...agent,
        instructions: 'Revise o PR {{pr}} do repo {{ repo }} e avise {{ responsavel }}.',
      })),
      skills: base.skills.map((skill) => ({
        ...skill,
        instructions: `${skill.instructions} Base: {{branch}}.`,
        files: skill.files.map((file) => ({ ...file, content: `${file.content}\nPR {{pr}}` })),
      })),
      inputs: [
        { name: 'pr', description: 'Número do PR.', required: true, example: '42' },
        { name: 'repo', description: 'Repositório.', required: true, example: 'agentis' },
        { name: 'branch', description: 'Base.', required: true, example: 'main' },
        { name: 'nota', description: 'Opcional.', required: false, example: '' },
      ],
    }
    const bundle = agentBundle(ws, 'revisor', ['seguranca/references/checklist.md'], {
      vars: { pr: '123', repo: 'blackred/agentis', branch: ' ' },
    })
    const prompt = bundle?.prompt ?? ''
    expect(prompt).toContain('Revise o PR 123 do repo blackred/agentis e avise {{ responsavel }}.')
    expect(prompt).toContain('Base:  .')
    expect(prompt).toContain('# Segredos\nPR 123')
    expect(prompt).toMatch(
      /## Parâmetros desta execução\n\npr: 123\nrepo: blackred\/agentis\nbranch: {2}\n?$/,
    )
    expect(bundle?.unresolvedVars).toEqual(['responsavel'])
    expect(bundle?.missingInputs).toEqual(['branch'])
    expect(bundle?.agent.instructions).toContain('{{pr}}')
    expect(bundle?.chars).toBe(prompt.length)
  })

  it('sem vars o prompt não muda e avisa os inputs obrigatórios', () => {
    const base = build()
    const ws: Workspace = {
      ...base,
      agents: base.agents.map((agent) => ({ ...agent, instructions: 'Use {{pr}}.' })),
      inputs: [{ name: 'pr', description: 'PR.', required: true, example: '1' }],
    }
    const plain = agentBundle(ws, 'revisor')
    expect(plain?.prompt).toContain('Use {{pr}}.')
    expect(plain?.prompt).not.toContain('Parâmetros desta execução')
    expect(plain?.unresolvedVars).toEqual(['pr'])
    expect(plain?.missingInputs).toEqual(['pr'])
    const empty = agentBundle(ws, 'revisor', 'index', { vars: {} })
    expect(empty?.prompt).toBe(plain?.prompt)
  })

  it('valida as vars pelo schema', () => {
    expect(agentBundleVarsSchema.safeParse({ pr: '1', 'base_branch-2': 'x' }).success).toBe(true)
    expect(agentBundleVarsSchema.safeParse({ '1pr': 'x' }).success).toBe(false)
    expect(agentBundleVarsSchema.safeParse({ pr: 'x'.repeat(2001) }).success).toBe(false)
    const many = Object.fromEntries(Array.from({ length: 31 }, (_, index) => [`k${index}`, 'v']))
    expect(agentBundleVarsSchema.safeParse(many).success).toBe(false)
  })
})
