import { describe, expect, it } from 'vitest'
import { createWorkspace } from '@agentis/core'
import { createTestContext } from '@agentis/core/testing'
import { createMemoryStorage } from '@/shared/platform/storage/memoryStorage'
import { documentToWorkspace } from './remoteDocument'
import { createSettingsRepository } from './settingsRepository'

describe('configurações por navegador', () => {
  it('começa com padrões e grava só o que mudou', async () => {
    const storage = createMemoryStorage()
    const settings = createSettingsRepository(storage)
    expect(await settings.getSettings()).toEqual({ effects: 'full' })
    await settings.updateSettings({ effects: 'reduced' })
    expect(await settings.getSettings()).toEqual({ effects: 'reduced' })
  })

  it('aceita o registro antigo que ainda tem lastWorkspaceId', async () => {
    const storage = createMemoryStorage({
      settings: JSON.stringify({
        format: 'agentis.settings',
        version: 1,
        lastWorkspaceId: 'x',
        effects: 'reduced',
      }),
    })
    expect(await createSettingsRepository(storage).getSettings()).toEqual({ effects: 'reduced' })
  })

  it('arquivo corrompido volta aos padrões', async () => {
    const storage = createMemoryStorage({ settings: '{quebrado' })
    expect((await createSettingsRepository(storage).getSettings()).effects).toBe('full')
  })

  it('serializa gravações simultâneas', async () => {
    const settings = createSettingsRepository(createMemoryStorage())
    await Promise.all([
      settings.updateSettings({ effects: 'reduced' }),
      settings.updateSettings({ effects: 'full' }),
    ])
    expect(await settings.getSettings()).toEqual({ effects: 'full' })
  })
})

describe('documento vindo da API', () => {
  it('converte o documento do servidor no workspace atual', () => {
    const created = createWorkspace('Remoto', createTestContext())
    if (!created.ok) throw new Error('falha ao criar')
    const result = documentToWorkspace(JSON.parse(JSON.stringify(created.value)))
    expect(result.ok && result.workspace.name).toBe('Remoto')
  })

  it('recusa documento inválido com os erros legíveis', () => {
    const result = documentToWorkspace({ id: 1 })
    expect(result.ok).toBe(false)
    expect(!result.ok && result.errors.length).toBeGreaterThan(0)
  })
})
