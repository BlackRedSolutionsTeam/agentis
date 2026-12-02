import { describe, expect, it } from 'vitest'
import { applyOps } from '../commands/applyOps'
import { opSchema } from '../commands/opSchema'
import type { Workspace } from '../types'
import { createWorkspace } from '../workspaceOps'
import { isExecutablePath, skillPackage } from './skillPackage'

function build(): Workspace {
  const created = createWorkspace('Scripts')
  if (!created.ok) throw new Error(created.error.message)
  const result = applyOps(
    created.value,
    [
      { op: 'create_agent', ref: 'dev', name: 'Dev', slug: 'dev' },
      { op: 'create_agent', ref: 'solo', name: 'Solo', slug: 'solo' },
      {
        op: 'create_skill',
        ref: 'build',
        name: 'Build',
        slug: 'build',
        description: 'Compila o projeto.',
        instructions: 'Rode scripts/build.',
        files: [
          { path: 'scripts/build', content: 'echo build' },
          { path: 'tools/lint.py', content: 'print(1)' },
          { path: 'references/notas.md', content: '# Notas' },
        ],
      },
      {
        op: 'create_skill',
        ref: 'deploy',
        name: 'Deploy',
        slug: 'deploy',
        instructions: 'Publique.',
      },
      { op: 'link_skill', agent: '$dev', skill: '$build' },
      { op: 'link_skill', agent: '$dev', skill: '$deploy' },
    ].map((item) => opSchema.parse(item)),
  )
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value.workspace
}

describe('skillPackage', () => {
  it('monta SKILL.md com frontmatter e os arquivos com o modo certo', () => {
    const ws = build()
    const skill = ws.skills.find((item) => item.slug === 'build')
    const pkg = skillPackage(ws, { skillId: skill?.id ?? '' })
    expect(pkg?.name).toBe('build')
    expect(pkg?.files.map((file) => [file.path, file.mode.toString(8)])).toEqual([
      ['build/SKILL.md', '644'],
      ['build/scripts/build', '755'],
      ['build/tools/lint.py', '755'],
      ['build/references/notas.md', '644'],
    ])
    const main = pkg?.files[0]?.content ?? ''
    expect(main.startsWith('---\nname: build\ndescription: Compila o projeto.\n---\n')).toBe(true)
    expect(main).toContain('# Build')
    expect(main).toContain('Rode scripts/build.')
    expect(pkg?.files[1]?.content).toBe('echo build\n')
    expect(pkg?.files[1]?.bytes).toBe(11)
  })

  it('com agente junta todas as skills ligadas a ele', () => {
    const ws = build()
    const dev = ws.agents.find((agent) => agent.slug === 'dev')
    const pkg = skillPackage(ws, { agentId: dev?.id ?? '' })
    expect(pkg?.skills).toEqual(['build', 'deploy'])
    expect(pkg?.files.map((file) => file.path)).toContain('deploy/SKILL.md')
    expect(pkg?.files.find((file) => file.path === 'deploy/SKILL.md')?.content).toContain(
      'description: Deploy',
    )
    const solo = ws.agents.find((agent) => agent.slug === 'solo')
    expect(skillPackage(ws, { agentId: solo?.id ?? '' })?.files).toEqual([])
  })

  it('devolve null para alvo inexistente', () => {
    const ws = build()
    expect(skillPackage(ws, { skillId: 'x' })).toBeNull()
    expect(skillPackage(ws, { agentId: 'x' })).toBeNull()
  })

  it('marca como executável script por extensão ou pasta scripts/', () => {
    expect(isExecutablePath('run.sh')).toBe(true)
    expect(isExecutablePath('a/b.TS')).toBe(true)
    expect(isExecutablePath('a.rb')).toBe(true)
    expect(isExecutablePath('a.pl')).toBe(true)
    expect(isExecutablePath('a.js')).toBe(true)
    expect(isExecutablePath('scripts/x.txt')).toBe(true)
    expect(isExecutablePath('docs/x.md')).toBe(false)
    expect(isExecutablePath('a.json')).toBe(false)
  })
})
