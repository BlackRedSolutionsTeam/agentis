import { describe, expect, it, vi } from 'vitest'
import { APP_INFO, createWorkspace } from '@agentis/core'
import { createTestContext } from '@agentis/core/testing'
import { createMemoryStorage } from '@/shared/platform/storage/memoryStorage'
import { documentToWorkspace } from './remoteDocument'
import { agentFileName, agentFileText } from './saveAgentFile'
import { importLegacyWorkflows, listLegacyWorkflows, markLegacyHandled } from './legacyWorkspaces'
import { createSettingsRepository } from './settingsRepository'

function agentFile(name: string): string {
  const created = createWorkspace(name, createTestContext())
  if (!created.ok) throw new Error('falha ao criar')
  return agentFileText(created.value, '2026-11-30T12:00:00.000Z')
}

describe('workflows antigos deste navegador', () => {
  it('lista os válidos e ignora os corrompidos', async () => {
    const storage = createMemoryStorage({
      'workspaces/a': agentFile('Antigo A'),
      'workspaces/b': 'isto não é um arquivo',
      'workspaces/c': agentFile('Antigo C'),
    })
    const found = await listLegacyWorkflows(storage)
    expect(found.map((entry) => entry.name).sort()).toEqual(['Antigo A', 'Antigo C'])
  })

  it('depois de tratado não oferece de novo', async () => {
    const storage = createMemoryStorage({ 'workspaces/a': agentFile('Antigo') })
    expect(await listLegacyWorkflows(storage)).toHaveLength(1)
    await markLegacyHandled(storage, 'dismissed')
    expect(await listLegacyWorkflows(storage)).toEqual([])
  })

  it('importa um a um e conta as falhas sem parar', async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('falhou'))
      .mockResolvedValueOnce({})
    const report = await importLegacyWorkflows(
      [
        { key: 'workspaces/a', name: 'A', text: 'a' },
        { key: 'workspaces/b', name: 'B', text: 'b' },
        { key: 'workspaces/c', name: 'C', text: 'c' },
      ],
      send,
    )
    expect(report).toEqual({ imported: 2, failed: 1 })
    expect(send).toHaveBeenCalledTimes(3)
  })
})

describe('configurações por navegador', () => {
  it('começa com padrões e grava só o que mudou', async () => {
    const storage = createMemoryStorage()
    const settings = createSettingsRepository(storage)
    expect(await settings.getSettings()).toEqual({ effects: 'full', exportTargets: [] })
    await settings.updateSettings({ exportTargets: ['claude-code', 'cursor'] })
    await settings.updateSettings({ effects: 'reduced' })
    expect(await settings.getSettings()).toEqual({
      effects: 'reduced',
      exportTargets: ['claude-code', 'cursor'],
    })
  })

  it('aceita o registro antigo que ainda tem lastWorkspaceId', async () => {
    const storage = createMemoryStorage({
      settings: JSON.stringify({
        format: 'agentis.settings',
        version: 1,
        lastWorkspaceId: 'x',
        effects: 'reduced',
        exportTargets: ['codex'],
      }),
    })
    expect(await createSettingsRepository(storage).getSettings()).toEqual({
      effects: 'reduced',
      exportTargets: ['codex'],
    })
  })

  it('arquivo corrompido volta aos padrões', async () => {
    const storage = createMemoryStorage({ settings: '{quebrado' })
    expect((await createSettingsRepository(storage).getSettings()).effects).toBe('full')
  })

  it('serializa gravações simultâneas', async () => {
    const settings = createSettingsRepository(createMemoryStorage())
    await Promise.all([
      settings.updateSettings({ effects: 'reduced' }),
      settings.updateSettings({ exportTargets: ['gemini-cli'] }),
    ])
    expect(await settings.getSettings()).toEqual({
      effects: 'reduced',
      exportTargets: ['gemini-cli'],
    })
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

  it('nome do arquivo exportado', () => {
    const created = createWorkspace('Revisão de Código', createTestContext())
    if (!created.ok) throw new Error('falha ao criar')
    expect(agentFileName(created.value)).toBe('revisao-de-codigo.agent')
    expect(agentFileText(created.value, 'x')).toContain(APP_INFO.name)
  })
})
