import { strFromU8, unzipSync } from 'fflate'
import fs from 'node:fs'
import path from 'node:path'
import {
  addAgent,
  addSkill,
  connect,
  createWorkspace,
  delegate,
  setExportOptions,
} from '@agentis/core'
import { buildExportBundle, zipBundle } from '@agentis/core/export'
import type { ExportOptions, Workspace } from '@agentis/core'
import { createTestContext } from '@agentis/core/testing'

type OpResult<T> = { ok: true; value: T } | { ok: false; error: unknown }

function unwrap<T>(result: OpResult<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

interface Added<T> {
  workspace: Workspace
  item: T
}

export interface E2eWorkspaceOptions {
  exportOptions: Partial<ExportOptions>
  agentTools?: string[]
  model?: string
}

export function buildChainWorkspace(options: E2eWorkspaceOptions): Workspace {
  const ctx = createTestContext()
  let ws = unwrap(createWorkspace('Time Teste', ctx))
  const ids = new Map<string, string>()
  const names = ['Orquestrador', 'Revisor', 'Analista', 'Apoio', 'Redator']
  for (const name of names) {
    const added = unwrap(
      addAgent(
        ws,
        {
          name,
          description: `Agente ${name} do time de teste.`,
          instructions: `Você é o ${name}. Siga a tarefa recebida e seja breve.`,
          ...(options.model === undefined ? {} : { model: options.model }),
          ...(options.agentTools === undefined ? {} : { tools: options.agentTools }),
        },
        ctx,
      ),
    ) as Added<{ id: string }>
    ws = added.workspace
    ids.set(name, added.item.id)
  }
  const link = (from: string, to: string): void => {
    const added = unwrap(
      delegate(ws, ids.get(from) ?? '', ids.get(to) ?? '', ctx),
    ) as Added<unknown>
    ws = added.workspace
  }
  link('Orquestrador', 'Revisor')
  link('Revisor', 'Analista')
  link('Analista', 'Apoio')
  link('Revisor', 'Redator')
  link('Redator', 'Revisor')
  for (const [name, owner] of [
    ['Padrão de código', 'Revisor'],
    ['Guia de estilo', 'Analista'],
  ] as const) {
    const skill = unwrap(
      addSkill(
        ws,
        { name, description: `${name}. Use sempre.`, instructions: `# ${name}\n\nSiga.` },
        ctx,
      ),
    ) as Added<{ id: string }>
    const linked = unwrap(
      connect(skill.workspace, ids.get(owner) ?? '', skill.item.id, ctx),
    ) as Added<unknown>
    ws = linked.workspace
  }
  return unwrap(setExportOptions(ws, options.exportOptions))
}

export interface ExtractedZip {
  files: Map<string, string>
  bytes: Uint8Array
}

export function exportZip(
  ws: Workspace,
  targets: Parameters<typeof buildExportBundle>[1],
): ExtractedZip {
  const bundle = unwrap(
    buildExportBundle(ws, targets, {
      app: { name: 'Agentis', version: '0.1.0' },
      exportedAt: '2026-11-30T15:00:00.000Z',
    }) as OpResult<{ files: { path: string; content: string }[] }>,
  )
  const bytes = zipBundle(bundle)
  const files = new Map<string, string>()
  for (const [name, data] of Object.entries(unzipSync(bytes))) files.set(name, strFromU8(data))
  return { files, bytes }
}

export function writeFiles(dir: string, files: Map<string, string>): void {
  for (const [name, content] of files) {
    const target = path.join(dir, name)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, content)
  }
}
