import { parse as parseToml } from 'smol-toml'
import { parse as parseYaml } from 'yaml'
import { describe, expect, it } from 'vitest'
import { tomlDocument, tomlMultiline, tomlString } from './toml'
import { yamlFrontmatter, yamlScalar } from './yaml'

const LINE_SEPARATOR = String.fromCharCode(0x2028)
const NEXT_LINE = String.fromCharCode(0x85)
const DELETE = String.fromCharCode(0x7f)
const BELL = String.fromCharCode(7)

const TRICKY_LINES = [
  'simples',
  'Use ao criar ou alterar rotas.',
  'com: dois pontos',
  'termina com dois pontos:',
  'aspas "duplas" e \'simples\'',
  '# parece comentário',
  'texto # com hash',
  'true',
  'No',
  'null',
  '~',
  '123',
  '1.5',
  '- item',
  '---',
  '@arroba',
  '*alias',
  '&ancora',
  '!tag',
  '{chaves}',
  '[colchetes]',
  '|',
  '>',
  '%diretiva',
  '`crase`',
  'barra \\ invertida',
  'acentuação, ç, ã e emoji 🚀',
  'espaço no fim ',
  ' espaço no início',
  `separador${LINE_SEPARATOR}de linha${NEXT_LINE}${DELETE}`,
  `sino${BELL}`,
  'linha um\nlinha dois',
]

const TRICKY_BLOCKS = [
  'um',
  'com """ triplas',
  'quatro """" aspas',
  '"""',
  'termina com aspas"',
  'termina com duas aspas""',
  'barra \\ e \\" e \\n literal',
  '\ncomeça com quebra',
  'tab\tinterno',
  `controle${BELL}${DELETE}`,
  'linha1\nlinha2\n\nlinha4',
  'acentuação 🚀',
  'termina com barra \\',
]

describe('yaml', () => {
  it.each(TRICKY_LINES)('faz ida e volta de %j como escalar', (line) => {
    const parsed = parseYaml(`chave: ${yamlScalar(line)}`) as { chave: unknown }
    expect(parsed.chave).toBe(line)
  })

  it('deixa texto simples sem aspas', () => {
    expect(yamlScalar('Use ao criar ou alterar rotas.')).toBe('Use ao criar ou alterar rotas.')
  })

  it('monta frontmatter com lista, pula lista vazia e separa o corpo', () => {
    const text = yamlFrontmatter(
      [
        ['name', 'dev-api'],
        ['description', 'com: dois pontos'],
        ['skills', ['a', 'b']],
        ['vazia', []],
      ],
      'Corpo\n',
    )
    expect(text).toBe(
      '---\nname: dev-api\ndescription: "com: dois pontos"\nskills:\n  - a\n  - b\n---\n\nCorpo\n',
    )
    const block = /^---\n([\s\S]*?)\n---\n/.exec(text)
    expect(parseYaml(block?.[1] ?? '')).toEqual({
      name: 'dev-api',
      description: 'com: dois pontos',
      skills: ['a', 'b'],
    })
  })

  it('termina no fechamento quando o corpo é vazio', () => {
    expect(yamlFrontmatter([['name', 'x']], '')).toBe('---\nname: x\n---\n')
  })
})

describe('toml', () => {
  it.each(TRICKY_LINES)('faz ida e volta de %j como string', (line) => {
    const parsed = parseToml(tomlDocument([['chave', tomlString(line)]]))
    expect(parsed['chave']).toBe(line)
  })

  it.each(TRICKY_BLOCKS)('faz ida e volta de %j como texto multilinha', (block) => {
    const parsed = parseToml(tomlDocument([['chave', tomlMultiline(block)]]))
    expect(parsed['chave']).toBe(block.endsWith('\n') ? block : `${block}\n`)
  })

  it('escreve o delimitador em linhas próprias', () => {
    expect(tomlMultiline('a\nb\n')).toBe('"""\na\nb\n"""')
  })
})
