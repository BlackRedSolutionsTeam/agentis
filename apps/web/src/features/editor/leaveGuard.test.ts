import { describe, expect, it, vi } from 'vitest'
import type { SaveStatus } from '@/features/workspace'
import type { ConfirmResult } from '@/shared/ui/confirmStore'
import { isClean, resolveLeave } from './leaveGuard'

function deps(options: {
  before: SaveStatus
  after?: SaveStatus
  answer?: ConfirmResult
  downloaded?: boolean
}) {
  let status = options.before
  const flush = vi.fn(() => {
    status = options.after ?? options.before
    return Promise.resolve()
  })
  const ask = vi.fn(() => Promise.resolve(options.answer ?? 'cancel'))
  const download = vi.fn(() => Promise.resolve(options.downloaded ?? true))
  return { status: () => status, flush, ask, download }
}

describe('resolveLeave', () => {
  it('sai direto quando nada está pendente', async () => {
    const d = deps({ before: 'saved' })
    expect(await resolveLeave(d)).toBe('leave')
    expect(d.flush).not.toHaveBeenCalled()
    expect(d.ask).not.toHaveBeenCalled()
  })

  it('grava o pendente antes de sair e não pergunta se deu certo', async () => {
    const d = deps({ before: 'pending', after: 'saved' })
    expect(await resolveLeave(d)).toBe('leave')
    expect(d.flush).toHaveBeenCalledTimes(1)
    expect(d.ask).not.toHaveBeenCalled()
  })

  it('com a API fora (erro) pergunta, e cancelar mantém a pessoa no editor', async () => {
    const d = deps({ before: 'error', answer: 'cancel' })
    expect(await resolveLeave(d)).toBe('stay')
    expect(d.ask).toHaveBeenCalledTimes(1)
  })

  it('com conflito pergunta e só descarta se a pessoa confirmar', async () => {
    expect(await resolveLeave(deps({ before: 'conflict', answer: 'confirm' }))).toBe('leave')
    expect(await resolveLeave(deps({ before: 'conflict', answer: 'cancel' }))).toBe('stay')
  })

  it('baixar o .agent antes de sair; se o download for cancelado, fica', async () => {
    const saved = deps({ before: 'error', answer: 'extra', downloaded: true })
    expect(await resolveLeave(saved)).toBe('leave')
    expect(saved.download).toHaveBeenCalledTimes(1)
    const cancelled = deps({ before: 'error', answer: 'extra', downloaded: false })
    expect(await resolveLeave(cancelled)).toBe('stay')
  })

  it('só idle e saved são estados limpos', () => {
    expect(isClean('idle')).toBe(true)
    expect(isClean('saved')).toBe(true)
    for (const status of ['pending', 'saving', 'error', 'conflict'] as const) {
      expect(isClean(status)).toBe(false)
    }
  })
})
