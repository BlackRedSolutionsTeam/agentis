import { describe, expect, it } from 'vitest'
import { createBrowserStorage } from './browserStorage'
import { createMemoryStorage } from './memoryStorage'
import { StorageError, type StorageAdapter } from './StorageAdapter'

class FakeStorage implements Storage {
  private readonly map = new Map<string, string>()
  quota = Infinity

  get length(): number {
    return this.map.size
  }

  clear(): void {
    this.map.clear()
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null
  }

  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null
  }

  removeItem(key: string): void {
    this.map.delete(key)
  }

  setItem(key: string, value: string): void {
    if (value.length > this.quota) throw new DOMException('cheio', 'QuotaExceededError')
    this.map.set(key, value)
  }
}

function contract(name: string, make: () => StorageAdapter) {
  describe(`contrato de StorageAdapter: ${name}`, () => {
    it('lê null quando a chave não existe', async () => {
      expect(await make().read('index')).toBeNull()
    })

    it('grava, lê, sobrescreve e remove', async () => {
      const storage = make()
      await storage.write('index', 'a')
      await storage.write('index', 'b')
      expect(await storage.read('index')).toBe('b')
      await storage.remove('index')
      expect(await storage.read('index')).toBeNull()
    })

    it('lista só as chaves de workspaces', async () => {
      const storage = make()
      await storage.write('index', 'x')
      await storage.write('settings', 'x')
      await storage.write('workspaces/um', 'x')
      await storage.write('workspaces/dois', 'x')
      expect((await storage.list('workspaces/')).sort()).toEqual([
        'workspaces/dois',
        'workspaces/um',
      ])
    })
  })
}

contract('memória', () => createMemoryStorage())
contract('navegador', () => createBrowserStorage(new FakeStorage()))

describe('browserStorage', () => {
  it('guarda com o prefixo versionado', async () => {
    const fake = new FakeStorage()
    await createBrowserStorage(fake).write('settings', 'x')
    expect(fake.getItem('agentis:v1:settings')).toBe('x')
  })

  it('ignora chaves de outros apps', async () => {
    const fake = new FakeStorage()
    fake.setItem('workspaces/intruso', 'x')
    expect(await createBrowserStorage(fake).list('workspaces/')).toEqual([])
  })

  it('transforma estouro de cota em storage-cheio', async () => {
    const fake = new FakeStorage()
    fake.quota = 3
    const failure = createBrowserStorage(fake).write('index', 'muito grande')
    await expect(failure).rejects.toBeInstanceOf(StorageError)
    await expect(failure).rejects.toMatchObject({ code: 'storage-cheio' })
  })
})
