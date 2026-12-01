import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SESSION_A, SESSION_B, createSandbox, type Sandbox } from './helpers/sandbox'

let box: Sandbox

beforeEach(() => {
  box = createSandbox()
})
afterEach(() => box.cleanup())

const A = () => box.as(SESSION_A, { AGENTIS_AGENT: 'orquestrador' })

function dirtyUp(): void {
  box.write('src/a.ts', 'export const a = 99\n')
  box.write('src/novo.ts', 'novo\n')
  fs.rmSync(box.path('src/b.ts'))
  box.write('src/c.ts', 'c\n')
  box.git('add', 'src/c.ts')
  box.git('commit', '-q', '-m', 'c')
  box.git('mv', 'src/c.ts', 'src/d.ts')
}

describe('linha de base', () => {
  it('arquivo modificado, novo, apagado e renomeado antes da sessão dão 12', () => {
    dirtyUp()
    for (const file of ['src/a.ts', 'src/novo.ts', 'src/b.ts', 'src/d.ts']) {
      expect(box.run(['check', file], { env: A() }).code, file).toBe(12)
      const guard = box.run(['guard', 'claude', 'pre-edit'], {
        env: A(),
        input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: file } }),
      })
      expect(guard.code, file).toBe(2)
      expect(guard.stderr).toContain('--reconhecer')
    }
  })

  it('claim sem --reconhecer dá 12 e com --reconhecer libera e grava o evento', () => {
    dirtyUp()
    expect(box.run(['claim', 'src/a.ts'], { env: A() }).code).toBe(12)
    expect(box.run(['claim', 'src/a.ts', '--reconhecer'], { env: A() }).code).toBe(0)
    expect(box.eventsOf('reconheceu')).toHaveLength(1)
    expect(box.run(['check', 'src/a.ts'], { env: A() }).code).toBe(0)
    const guard = box.run(['guard', 'claude', 'pre-edit'], {
      env: A(),
      input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: 'src/a.ts' } }),
    })
    expect(guard.code).toBe(0)
  })

  it('a edição depois do reconhecimento não conta como pré-existente nem some do "você alterou"', () => {
    dirtyUp()
    box.run(['claim', 'src/a.ts', '--reconhecer'], { env: A() })
    box.write('src/a.ts', 'export const a = 100\n')
    box.run(['guard', 'claude', 'post-edit'], {
      env: A(),
      input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: 'src/a.ts' } }),
    })
    const report = JSON.parse(box.run(['reconcile', '--json'], { env: A() }).stdout) as {
      seus: string[]
      naoSeus: string[]
    }
    expect(report.seus).toContain('src/a.ts')
    expect(report.naoSeus).not.toContain('src/a.ts')
    expect(report.naoSeus).toContain('src/novo.ts')
  })

  it('arquivo limpo não é pré-existente', () => {
    expect(box.run(['check', 'src/a.ts'], { env: A() }).code).toBe(0)
  })

  it('sem git: aviso e nada bloqueado pela linha de base', () => {
    fs.rmSync(box.path('.git'), { recursive: true, force: true })
    const status = box.run(['status'], { env: A() })
    expect(status.stdout).toContain('Sem git')
    expect(box.run(['check', 'src/a.ts'], { env: A() }).code).toBe(0)
    const baseline = box.run(['baseline', '--json'], { env: A() })
    expect((JSON.parse(baseline.stdout) as { git: boolean }).git).toBe(false)
  })

  it('baseline não refaz sem --refazer e refaz com ele', () => {
    box.run(['baseline'], { env: A() })
    box.write('src/a.ts', 'mudou\n')
    const count = (...extra: string[]) =>
      (
        JSON.parse(box.run(['baseline', ...extra, '--json'], { env: A() }).stdout) as {
          arquivos: number
        }
      ).arquivos
    expect(count()).toBe(0)
    expect(count('--refazer')).toBe(1)
  })

  it('cada sessão tem a sua linha de base', () => {
    box.run(['baseline'], { env: A() })
    box.write('src/a.ts', 'mudou\n')
    expect(box.run(['check', 'src/a.ts'], { env: box.as(SESSION_B) }).code).toBe(12)
  })
})
