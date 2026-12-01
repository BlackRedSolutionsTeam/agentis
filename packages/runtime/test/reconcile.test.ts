import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { claudeEdit } from './helpers/hookInputs'
import { SESSION_A, SESSION_B, createSandbox, type Sandbox } from './helpers/sandbox'

let box: Sandbox

beforeEach(() => {
  box = createSandbox()
})
afterEach(() => box.cleanup())

const A = () => box.as(SESSION_A, { AGENTIS_AGENT: 'orquestrador' })
const B = () => box.as(SESSION_B, { AGENTIS_AGENT: 'revisor' })

describe('reconciliação', () => {
  it('sessão única: edição por shell vira alterou de reconciliação com aviso', () => {
    box.run(['baseline'], { env: A() })
    fs.writeFileSync(box.path('src/a.ts'), 'export const a = 5\n')
    const result = box.run(['reconcile'], { env: A() })
    expect(result.stdout).toContain('Arquivos que você alterou: src/a.ts')
    expect(result.stdout).toContain('git add -- src/a.ts')
    expect(box.eventsOf('alterou').at(-1)).toMatchObject({
      origem: 'reconciliacao',
      sessao: SESSION_A,
    })
    expect(box.eventsOf('aviso').some((e) => e.motivo === 'edicao-nao-anunciada')).toBe(true)
    const again = box.run(['reconcile'], { env: A() })
    expect(box.eventsOf('alterou')).toHaveLength(1)
    expect(again.stdout).toContain('src/a.ts')
  })

  it('duas sessões ativas: mudança sem autor', () => {
    box.run(['baseline'], { env: A() })
    box.run(['baseline'], { env: B() })
    fs.writeFileSync(box.path('src/a.ts'), 'export const a = 6\n')
    const result = box.run(['reconcile'], { env: A() })
    expect(result.stdout).toContain('Sem autor: src/a.ts')
    expect(box.eventsOf('aviso').some((e) => e.motivo === 'mudanca-sem-autor')).toBe(true)
    expect(box.eventsOf('alterou')).toHaveLength(0)
    box.run(['reconcile'], { env: A() })
    expect(box.eventsOf('aviso').filter((e) => e.motivo === 'mudanca-sem-autor')).toHaveLength(1)
  })

  it('post-shell em arquivo reservado por outro: aviso e decision block', () => {
    box.run(['baseline'], { env: A() })
    box.run(['claim', 'src/b.ts'], { env: B() })
    fs.writeFileSync(box.path('src/b.ts'), 'export const b = 77\n')
    const result = box.run(['guard', 'claude', 'post-shell'], {
      env: A(),
      input: JSON.stringify({
        session_id: 'x',
        tool_name: 'Bash',
        tool_input: { command: 'sed -i' },
      }),
    })
    expect(result.code).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({ decision: 'block' })
    expect(box.eventsOf('aviso').some((e) => e.motivo === 'mudou-arquivo-reservado')).toBe(true)
  })

  it('post-shell ignora apply_patch e ferramentas MCP', () => {
    box.run(['baseline'], { env: A() })
    fs.writeFileSync(box.path('src/b.ts'), 'x\n')
    for (const name of ['apply_patch', 'mcp__agentis-bus__bus_post']) {
      const result = box.run(['guard', 'codex', 'post-shell'], {
        env: A(),
        input: JSON.stringify({ tool_name: name }),
      })
      expect(result.stdout).toBe('')
    }
    expect(box.eventsOf('alterou')).toHaveLength(0)
  })

  it('--final libera as reservas, publica terminou, encerra e lista sem os pré-existentes', () => {
    fs.writeFileSync(box.path('src/a.ts'), 'preexistente\n')
    box.run(['baseline'], { env: A() })
    box.run(['claim', 'src/b.ts'], { env: A() })
    fs.writeFileSync(box.path('src/b.ts'), 'meu\n')
    box.run(['guard', 'claude', 'post-edit'], {
      env: A(),
      input: JSON.stringify(claudeEdit('src/b.ts')),
    })
    const result = box.run(['reconcile', '--final', '--resumo', 'fim'], { env: A() })
    expect(result.stdout).toContain('Arquivos que você alterou: src/b.ts')
    expect(result.stdout).toContain('Não são seus: src/a.ts')
    expect(result.stdout).toContain('git add -- src/b.ts')
    expect(box.statusBody().reservas).toHaveLength(0)
    expect(box.eventsOf('terminou').at(-1)).toMatchObject({ resumo: 'fim' })
    const session = JSON.parse(
      fs.readFileSync(box.path('.agentis', 'run', 'sessoes', SESSION_A, 'sessao.json'), 'utf8'),
    ) as { status: string }
    expect(session.status).toBe('encerrada')
  })

  it('turn-end e session-end fazem a reconciliação', () => {
    box.run(['baseline'], { env: A() })
    fs.writeFileSync(box.path('src/b.ts'), 'y\n')
    box.run(['guard', 'claude', 'turn-end'], { env: A(), input: '{}' })
    expect(box.eventsOf('alterou')).toHaveLength(1)
    box.run(['guard', 'claude', 'session-end'], { env: A(), input: '{}' })
    expect(box.eventsOf('terminou')).toHaveLength(1)
  })
})
