import fs from 'node:fs'
import { expect, it } from 'vitest'
import {
  alive,
  box,
  env,
  estado,
  logs,
  posix,
  task,
  until,
  useDelegateSandbox,
} from './helpers/delegate'

useDelegateSandbox()

posix('delegar (CLI falso): prazo', () => {
  it('prazo: filho e neto dormindo morrem em até tempo + 12 s e o status é tempo-esgotado', async () => {
    const file = task('prazo', 'FAKE:sem-esperar\nFAKE:dorme\ndelegue: analista\nFAKE:dorme')
    const begun = box.run(
      [
        'delegar',
        'iniciar',
        'revisor',
        '--de',
        'orquestrador',
        '--arquivo',
        file,
        '--tempo',
        '0.85',
      ],
      { env },
    )
    expect(begun.code).toBe(0)
    const started = Date.now()
    expect(await until(() => logs().length === 2, 30000)).toBe(true)
    const pids = logs().map((entry) => entry.pid)
    expect(await until(() => pids.every((pid) => !alive(pid)), 75000)).toBe(true)
    expect(Date.now() - started).toBeLessThan(51000 + 12000)
    const ids = fs.readdirSync(box.trusted('delegacoes'))
    await until(() => ids.every((id) => estado(id).status !== 'rodando'), 20000)
    expect(ids.map((id) => estado(id).status)).toEqual(Array(2).fill('tempo-esgotado'))
    const id = /g-[a-z2-7]+/.exec(begun.stdout)?.[0] ?? ''
    expect(box.run(['delegar', 'resultado', id], { env }).code).toBe(5)
  }, 150000)
})
