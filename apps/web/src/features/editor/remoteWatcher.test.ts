import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RemoteEvent } from '@/shared/api/contract'
import { createWatcher, parseRemoteEvent, type EventSourceLike } from './remoteWatcher'

class FakeSource implements EventSourceLike {
  onopen: ((event: Event) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  closed = false
  private readonly listeners = new Map<string, (event: { data: string }) => void>()

  addEventListener(type: string, listener: (event: { data: string }) => void): void {
    this.listeners.set(type, listener)
  }

  close(): void {
    this.closed = true
  }

  emit(type: string, data: string): void {
    this.listeners.get(type)?.({ data })
  }

  fail(): void {
    this.onerror?.(new Event('error'))
  }

  open(): void {
    this.onopen?.(new Event('open'))
  }
}

function setup(visible = true) {
  const source = new FakeSource()
  const events: RemoteEvent[] = []
  const deleted = vi.fn()
  const fetchHead = vi.fn(() =>
    Promise.resolve({ revision: 9, updatedAt: 'x', lastEditSource: 'mcp' as const }),
  )
  const watcher = createWatcher({
    url: '/api/workflows/w/events',
    openSource: () => source,
    fetchHead,
    onEvent: (event) => events.push(event),
    onDeleted: deleted,
    isVisible: () => visible,
  })
  return { source, events, deleted, fetchHead, watcher }
}

describe('parseRemoteEvent', () => {
  it('lê o evento válido e descarta o resto', () => {
    expect(parseRemoteEvent('{"revision":3,"source":"mcp","clientName":"Claude Code"}')).toEqual({
      revision: 3,
      source: 'mcp',
      clientName: 'Claude Code',
    })
    expect(parseRemoteEvent('{"revision":"x"}')).toBeNull()
    expect(parseRemoteEvent('não é json')).toBeNull()
  })
})

describe('createWatcher', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('repassa updated e deleted', () => {
    const { source, events, deleted, watcher } = setup()
    watcher.start()
    source.emit('updated', '{"revision":2,"source":"web","clientId":"abc"}')
    source.emit('deleted', '{}')
    expect(events).toEqual([{ revision: 2, source: 'web', clientId: 'abc' }])
    expect(deleted).toHaveBeenCalledTimes(1)
  })

  it('depois de 3 erros faz polling do head a cada 10 s com a aba visível', async () => {
    const { source, events, fetchHead, watcher } = setup()
    watcher.start()
    source.fail()
    source.fail()
    expect(fetchHead).not.toHaveBeenCalled()
    source.fail()
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchHead).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fetchHead).toHaveBeenCalledTimes(2)
    expect(events.at(-1)).toMatchObject({ revision: 9, source: 'mcp' })
  })

  it('não consulta o head com a aba oculta', async () => {
    const { source, fetchHead, watcher } = setup(false)
    watcher.start()
    source.fail()
    source.fail()
    source.fail()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(fetchHead).not.toHaveBeenCalled()
  })

  it('ao reconectar para o polling e confere o head', async () => {
    const { source, fetchHead, watcher } = setup()
    watcher.start()
    source.fail()
    source.fail()
    source.fail()
    await vi.advanceTimersByTimeAsync(0)
    fetchHead.mockClear()
    source.open()
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchHead).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(fetchHead).toHaveBeenCalledTimes(1)
  })

  it('stop fecha a conexão e o polling', async () => {
    const { source, fetchHead, watcher } = setup()
    watcher.start()
    source.fail()
    source.fail()
    source.fail()
    await vi.advanceTimersByTimeAsync(0)
    fetchHead.mockClear()
    watcher.stop()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(source.closed).toBe(true)
    expect(fetchHead).not.toHaveBeenCalled()
  })
})
