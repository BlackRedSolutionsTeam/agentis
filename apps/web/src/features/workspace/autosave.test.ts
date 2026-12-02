import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_EXPORT_OPTIONS, type Workspace } from '@agentis/core'
import { createAutosave } from './autosave'

function doc(name: string): Workspace {
  return {
    id: 'ws',
    name,
    description: '',
    agents: [],
    skills: [],
    links: [],
    delegations: [],
    exportOptions: DEFAULT_EXPORT_OPTIONS,
    inputs: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    createdAt: '2026-11-30T12:00:00.000Z',
    updatedAt: '2026-11-30T12:00:00.000Z',
  }
}

function deferred() {
  let resolve: () => void = () => undefined
  let reject: (error: Error) => void = () => undefined
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('autosave', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('junta edições seguidas em uma gravação só, 800 ms depois da última', async () => {
    const save = vi.fn(() => Promise.resolve())
    const autosave = createAutosave({ save })
    autosave.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(500)
    autosave.schedule(doc('b'))
    await vi.advanceTimersByTimeAsync(799)
    expect(save).not.toHaveBeenCalled()
    expect(autosave.getSnapshot().status).toBe('pending')
    await vi.advanceTimersByTimeAsync(1)
    expect(save).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledWith(doc('b'))
    expect(autosave.getSnapshot().status).toBe('saved')
  })

  it('grava no máximo 5 s depois da primeira edição pendente', async () => {
    const save = vi.fn(() => Promise.resolve())
    const autosave = createAutosave({ save })
    for (let step = 0; step < 8; step += 1) {
      autosave.schedule(doc(String(step)))
      await vi.advanceTimersByTimeAsync(700)
    }
    expect(save).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBeGreaterThanOrEqual(0)
  })

  it('percorre idle, pending, saving e saved', async () => {
    const gate = deferred()
    const autosave = createAutosave({ save: () => gate.promise })
    const seen: string[] = []
    autosave.subscribe((snapshot) => seen.push(snapshot.status))
    expect(autosave.getSnapshot().status).toBe('idle')
    autosave.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(800)
    expect(autosave.getSnapshot().status).toBe('saving')
    gate.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(seen).toEqual(['pending', 'saving', 'saved'])
  })

  it('edição durante a gravação volta para pending e grava a mais recente depois', async () => {
    const gates = [deferred(), deferred()]
    const save = vi.fn((workspace: Workspace) => {
      void workspace
      const gate = gates[save.mock.calls.length - 1]
      return gate?.promise ?? Promise.resolve()
    })
    const autosave = createAutosave({ save })
    autosave.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(800)
    autosave.schedule(doc('b'))
    autosave.schedule(doc('c'))
    expect(autosave.getSnapshot().status).toBe('saving')
    gates[0]?.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(autosave.getSnapshot().status).toBe('pending')
    await vi.advanceTimersByTimeAsync(800)
    expect(save).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenLastCalledWith(doc('c'))
    gates[1]?.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(autosave.getSnapshot().status).toBe('saved')
  })

  it('tenta de novo com espera crescente e guarda o erro', async () => {
    const failures = [new Error('1'), new Error('2'), new Error('3')]
    const save = vi.fn(() => {
      const failure = failures.shift()
      return failure === undefined ? Promise.resolve() : Promise.reject(failure)
    })
    const autosave = createAutosave({ save })
    autosave.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(800)
    expect(autosave.getSnapshot()).toMatchObject({ status: 'error', error: { message: '1' } })
    await vi.advanceTimersByTimeAsync(999)
    expect(save).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(save).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1999)
    expect(save).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(save).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).toHaveBeenCalledTimes(4)
    expect(autosave.getSnapshot().status).toBe('saved')
  })

  it('repete o último intervalo sem desistir', async () => {
    const save = vi.fn(() => Promise.reject(new Error('sempre')))
    const autosave = createAutosave({ save, retryDelaysMs: [100, 200] })
    autosave.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(800)
    await vi.advanceTimersByTimeAsync(100)
    await vi.advanceTimersByTimeAsync(200)
    await vi.advanceTimersByTimeAsync(200)
    await vi.advanceTimersByTimeAsync(200)
    expect(save).toHaveBeenCalledTimes(5)
    expect(autosave.getSnapshot().status).toBe('error')
  })

  it('erro permanente (404, 413) não agenda nova tentativa e só reenvia numa nova ação', async () => {
    const save = vi.fn(() => Promise.reject(new Error('permanente')))
    const autosave = createAutosave({ save, isPermanent: () => true })
    autosave.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(800)
    expect(save).toHaveBeenCalledTimes(1)
    expect(autosave.getSnapshot()).toMatchObject({ status: 'error' })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(autosave.peekPending()).toEqual(doc('a'))
    autosave.schedule(doc('b'))
    await vi.advanceTimersByTimeAsync(800)
    expect(save).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(save).toHaveBeenCalledTimes(2)
  })

  it('erro transitório continua repetindo', async () => {
    const save = vi.fn(() => Promise.reject(new Error('transitório')))
    const autosave = createAutosave({ save, isPermanent: () => false, retryDelaysMs: [100] })
    autosave.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(1500)
    expect(save.mock.calls.length).toBeGreaterThan(3)
  })

  it('edição feita durante a gravação em andamento fica visível em peekPending', async () => {
    const gate = deferred()
    const save = vi.fn(() => gate.promise)
    const autosave = createAutosave({ save })
    autosave.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(800)
    expect(autosave.peekPending()).toBeNull()
    autosave.schedule(doc('b'))
    expect(autosave.getSnapshot().status).toBe('saving')
    expect(autosave.peekPending()).toEqual(doc('b'))
    gate.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(autosave.getSnapshot().status).toBe('pending')
  })

  it('flush grava o pendente na hora', async () => {
    const save = vi.fn(() => Promise.resolve())
    const autosave = createAutosave({ save })
    autosave.schedule(doc('a'))
    await autosave.flush()
    expect(save).toHaveBeenCalledTimes(1)
    expect(autosave.getSnapshot().status).toBe('saved')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('flush espera a gravação em andamento e depois grava o pendente', async () => {
    const gate = deferred()
    const order: string[] = []
    const save = vi.fn(async (workspace: Workspace) => {
      order.push(`inicio:${workspace.name}`)
      if (workspace.name === 'a') await gate.promise
      order.push(`fim:${workspace.name}`)
    })
    const autosave = createAutosave({ save })
    autosave.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(800)
    autosave.schedule(doc('b'))
    const flushed = autosave.flush()
    gate.resolve()
    await flushed
    expect(order).toEqual(['inicio:a', 'fim:a', 'inicio:b', 'fim:b'])
    expect(autosave.getSnapshot().status).toBe('saved')
  })

  it('flush não trava quando a gravação falha', async () => {
    const autosave = createAutosave({ save: () => Promise.reject(new Error('falhou')) })
    autosave.schedule(doc('a'))
    await autosave.flush()
    expect(autosave.getSnapshot().status).toBe('error')
  })

  it('cancel descarta o pendente', async () => {
    const save = vi.fn(() => Promise.resolve())
    const autosave = createAutosave({ save })
    autosave.schedule(doc('a'))
    autosave.cancel()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(save).not.toHaveBeenCalled()
    expect(autosave.getSnapshot().status).toBe('idle')
  })

  it('depois de dispose, uma gravação final que falha não agenda nova tentativa', async () => {
    const save = vi.fn(() => Promise.reject(new Error('disco')))
    const autosave = createAutosave({ save })
    autosave.schedule(doc('a'))
    await autosave.flush()
    expect(save).toHaveBeenCalledTimes(1)
    autosave.dispose()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('dispose durante a gravação final não deixa nenhuma nova tentativa viva', async () => {
    const gate = deferred()
    const save = vi.fn(() => gate.promise)
    const autosave = createAutosave({ save })
    autosave.schedule(doc('a'))
    const finalFlush = autosave.flush()
    autosave.dispose()
    gate.reject(new Error('disco'))
    await finalFlush
    await vi.advanceTimersByTimeAsync(60_000)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('depois de dispose, schedule é ignorado', async () => {
    const save = vi.fn(() => Promise.resolve())
    const autosave = createAutosave({ save })
    autosave.dispose()
    autosave.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(save).not.toHaveBeenCalled()
  })

  it('cancel descarta a gravação agendada e nada é gravado depois', async () => {
    const save = vi.fn(() => Promise.resolve())
    const autosave = createAutosave({ save })
    autosave.schedule(doc('a'))
    autosave.cancel()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(save).not.toHaveBeenCalled()
  })

  it('conflito para as tentativas, mantém o pendente e muda o estado', async () => {
    const save = vi.fn(() => Promise.reject(new Error('conflito')))
    const autosave = createAutosave({ save, isConflict: (cause) => cause instanceof Error })
    autosave.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(800)
    expect(autosave.getSnapshot().status).toBe('conflict')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('edição durante o conflito não agenda gravação', async () => {
    const save = vi.fn(() => Promise.reject(new Error('conflito')))
    const autosave = createAutosave({ save, isConflict: () => true })
    autosave.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(800)
    autosave.schedule(doc('b'))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(autosave.getSnapshot().status).toBe('conflict')
  })

  it('resume depois do conflito grava a edição mais recente', async () => {
    let fail = true
    const save = vi.fn((workspace: Workspace) => {
      void workspace
      return fail ? Promise.reject(new Error('conflito')) : Promise.resolve()
    })
    const autosave = createAutosave({ save, isConflict: () => fail })
    autosave.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(800)
    autosave.schedule(doc('b'))
    fail = false
    autosave.resume()
    expect(autosave.getSnapshot().status).toBe('pending')
    await vi.advanceTimersByTimeAsync(800)
    expect(save).toHaveBeenLastCalledWith(doc('b'))
    expect(autosave.getSnapshot().status).toBe('saved')
  })

  it('cancel descarta o pendente e sai do conflito', async () => {
    const save = vi.fn(() => Promise.reject(new Error('conflito')))
    const autosave = createAutosave({ save, isConflict: () => true })
    autosave.schedule(doc('a'))
    await vi.advanceTimersByTimeAsync(800)
    autosave.cancel()
    expect(autosave.getSnapshot().status).toBe('idle')
    expect(autosave.peekPending()).toBeNull()
  })

  it('registra o horário da última gravação', async () => {
    let clock = 1000
    const autosave = createAutosave({ save: () => Promise.resolve(), now: () => clock })
    autosave.schedule(doc('a'))
    clock = 5000
    await vi.advanceTimersByTimeAsync(800)
    expect(autosave.getSnapshot().savedAt).toBe(5000)
  })

  it('peekPending devolve o pendente só quando nada está em andamento', async () => {
    const gate = deferred()
    const autosave = createAutosave({ save: () => gate.promise })
    autosave.schedule(doc('a'))
    expect(autosave.peekPending()).toEqual(doc('a'))
    await vi.advanceTimersByTimeAsync(800)
    expect(autosave.peekPending()).toBeNull()
    gate.resolve()
    await vi.advanceTimersByTimeAsync(0)
  })
})
