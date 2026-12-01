import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { parseAgentFile } from '../agent-file/parseAgentFile'
import { EXPORT_TARGET_IDS } from '../types'
import { buildExportBundle } from './buildExport'
import { buildTwoAgentsThreeSkills, EXPORT_CONTEXT, unwrap } from './exportFixtures'
import { zipBundle } from './zip'

describe('zipBundle', () => {
  const workspace = buildTwoAgentsThreeSkills()
  const bundle = unwrap(buildExportBundle(workspace, EXPORT_TARGET_IDS, EXPORT_CONTEXT))

  it('descompacta com os mesmos caminhos e conteúdos', () => {
    const entries = unzipSync(zipBundle(bundle))
    expect(Object.keys(entries).sort()).toEqual(bundle.files.map((file) => file.path))
    for (const file of bundle.files) {
      expect(strFromU8(entries[file.path] ?? new Uint8Array())).toBe(file.content)
    }
  })

  it('guarda um .agent que o Agentis reimporta com o workspace idêntico', () => {
    const entries = unzipSync(zipBundle(bundle))
    const text = strFromU8(entries[bundle.agentFilePath] ?? new Uint8Array())
    const parsed = parseAgentFile(text, text.length)
    expect(parsed.ok).toBe(true)
    expect(parsed.ok && parsed.workspace).toEqual(workspace)
  })

  it('gera os mesmos bytes em exportações repetidas', () => {
    const again = unwrap(buildExportBundle(workspace, EXPORT_TARGET_IDS, EXPORT_CONTEXT))
    expect(zipBundle(again)).toEqual(zipBundle(bundle))
  })

  it('põe tudo dentro da pasta pai quando informada', () => {
    const names = Object.keys(unzipSync(zipBundle(bundle, 'time-de-api'))).sort()
    expect(names).toEqual(bundle.files.map((file) => `time-de-api/${file.path}`))
  })

  it('não leva nenhum caminho absoluto nem com ..', () => {
    const names = Object.keys(unzipSync(zipBundle(bundle)))
    expect(names.some((name) => name.startsWith('/') || name.split('/').includes('..'))).toBe(false)
  })
})
