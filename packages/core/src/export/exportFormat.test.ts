import { describe, expect, it } from 'vitest'
import { defaultBaseName, exportFileName, fileCountLabel, formatBytes } from './exportFormat'

describe('exportFileName', () => {
  it('acrescenta a extensão uma vez só', () => {
    expect(exportFileName('meu-time', 'zip', 'workspace')).toBe('meu-time.zip')
    expect(exportFileName('meu-time.ZIP', 'zip', 'workspace')).toBe('meu-time.zip')
  })

  it('troca caracteres proibidos por hífen', () => {
    expect(exportFileName('a/b:c*d', 'agent', 'workspace')).toBe('a-b-c-d.agent')
  })

  it('usa o nome padrão quando sobra nada', () => {
    expect(exportFileName('  ...  ', 'zip', 'workspace')).toBe('workspace.zip')
    expect(exportFileName('', 'agent', 'meu-time')).toBe('meu-time.agent')
  })

  it('limita o tamanho do nome', () => {
    expect(exportFileName('a'.repeat(200), 'zip', 'x').length).toBe(84)
  })
})

describe('defaultBaseName', () => {
  it('vira slug do nome do workspace', () => {
    expect(defaultBaseName('Time de API')).toBe('time-de-api')
    expect(defaultBaseName('123')).toBe('workspace')
  })
})

describe('formatBytes', () => {
  it('escolhe a unidade', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(150 * 1024)).toBe('150 KB')
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB')
  })
})

describe('fileCountLabel', () => {
  it('flexiona o plural', () => {
    expect(fileCountLabel(1)).toBe('1 arquivo')
    expect(fileCountLabel(3)).toBe('3 arquivos')
  })
})
