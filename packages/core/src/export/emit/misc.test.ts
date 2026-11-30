import { describe, expect, it } from 'vitest'
import { buildFileTreePreview, formatFileTree } from './fileTree'
import { isSafeExportPath, mergeFiles } from './mergeFiles'

describe('mergeFiles', () => {
  it('junta arquivos idênticos no mesmo caminho e ordena', () => {
    const result = mergeFiles([
      { path: 'b.md', content: 'x' },
      { path: 'a.md', content: 'y' },
      { path: 'b.md', content: 'x' },
    ])
    expect(result).toEqual({
      ok: true,
      value: [
        { path: 'a.md', content: 'y' },
        { path: 'b.md', content: 'x' },
      ],
    })
  })

  it('falha com dois conteúdos diferentes no mesmo caminho', () => {
    const result = mergeFiles([
      { path: '.agents/skills/a/SKILL.md', content: 'um' },
      { path: '.agents/skills/a/SKILL.md', content: 'dois' },
    ])
    expect(result).toMatchObject({ ok: false, error: { code: 'path-conflict' } })
  })

  it('falha com caminhos que só diferem em maiúsculas', () => {
    const result = mergeFiles([
      { path: 'A.md', content: 'x' },
      { path: 'a.md', content: 'x' },
    ])
    expect(result).toMatchObject({ ok: false, error: { code: 'path-conflict' } })
  })

  it.each([
    '../fora.md',
    '/abs.md',
    'a/../b.md',
    'a//b.md',
    'a\\b.md',
    '',
    'a/.',
    'a/b.',
    'a b.md',
  ])('recusa o caminho inseguro %j', (path) => {
    expect(isSafeExportPath(path)).toBe(false)
    expect(mergeFiles([{ path, content: 'x' }])).toMatchObject({
      ok: false,
      error: { code: 'unsafe-path' },
    })
  })

  it.each(['.claude/agents/a.md', 'AGENTS.md', '.agents/skills/x/references/a_b-1.md'])(
    'aceita o caminho %j',
    (path) => {
      expect(isSafeExportPath(path)).toBe(true)
    },
  )
})

describe('buildFileTreePreview', () => {
  const files = [
    { path: 'AGENTS.md', content: 'abc' },
    { path: '.claude/agents/a.md', content: 'ç' },
    { path: '.claude/skills/x/SKILL.md', content: '12345' },
    { path: '.claude/skills/x/ref/doc.md', content: '12' },
  ]

  it('agrupa por pasta, com pastas primeiro e bytes somados', () => {
    const tree = buildFileTreePreview(files)
    expect(tree.map((node) => `${node.kind}:${node.name}:${node.bytes}`)).toEqual([
      'directory:.claude:9',
      'file:AGENTS.md:3',
    ])
    const skills = tree[0]?.children.find((node) => node.name === 'skills')
    expect(skills?.path).toBe('.claude/skills')
    expect(skills?.children[0]?.children.map((node) => node.name)).toEqual(['ref', 'SKILL.md'])
  })

  it('desenha a árvore em texto', () => {
    expect(formatFileTree(buildFileTreePreview(files))).toBe(
      [
        '├── .claude/',
        '│   ├── agents/',
        '│   │   └── a.md',
        '│   └── skills/',
        '│       └── x/',
        '│           ├── ref/',
        '│           │   └── doc.md',
        '│           └── SKILL.md',
        '└── AGENTS.md',
      ].join('\n'),
    )
  })

  it('devolve lista vazia sem arquivos', () => {
    expect(buildFileTreePreview([])).toEqual([])
    expect(formatFileTree([])).toBe('')
  })
})
