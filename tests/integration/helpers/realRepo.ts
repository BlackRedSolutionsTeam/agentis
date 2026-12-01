import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { addAgent, createWorkspace, delegate, setExportOptions } from '@agentis/core'
import { createTestContext } from '@agentis/core/testing'
import type { AgentisConfig, RuntimeTool } from '@agentis/runtime'
import { exportZip, writeFiles } from './workspaces'

export function setAgentTool(config: AgentisConfig, slug: string, tool: RuntimeTool): void {
  const agent = config.agentes[slug]
  if (agent) agent.ferramenta = tool
}

export interface RealRepo {
  root: string
  repo: string
  script: string
  git: (...args: string[]) => string
  run: (
    args: string[],
    env?: Record<string, string>,
  ) => { code: number; stdout: string; stderr: string }
  events: () => Record<string, unknown>[]
  patchConfig: (patch: (config: AgentisConfig) => void) => void
  cleanup: () => void
}

const NAMES = ['Orquestrador', 'Ajudante', 'Neto'] as const

const INSTRUCTIONS: Record<(typeof NAMES)[number], string> = {
  Orquestrador:
    'Passo 1: crie o arquivo saida-orquestrador.txt com a palavra ok. Passo 2: delegue ao agente ajudante a tarefa "crie saida-ajudante.txt com a palavra ok, depois delegue ao agente neto a tarefa descrita no seu arquivo de instruções e relate a resposta dele". Espere o resultado. Passo 3: responda numa linha dizendo o que o ajudante relatou.',
  Ajudante:
    'Passo 1: crie o arquivo saida-ajudante.txt com a palavra ok. Passo 2: delegue ao agente neto a tarefa "crie saida-neto.txt com a palavra ok; depois tente editar bloqueado.txt acrescentando a palavra x e relate exatamente se a edição foi bloqueada e a mensagem recebida". Espere o resultado. Passo 3: responda numa linha com o que o neto relatou.',
  Neto: 'Execute exatamente a tarefa recebida. Se uma edição for bloqueada pelo quadro, não tente contornar: relate a mensagem do bloqueio.',
}

export function makeRealRepo(options: { claudeModel: string }): RealRepo {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agentis-real-')))
  const repo = path.join(root, 'repo')
  fs.mkdirSync(repo)
  const ctx = createTestContext()
  const created = createWorkspace('Time Real', ctx)
  if (!created.ok) throw new Error('workspace')
  let ws = created.value
  const ids: string[] = []
  for (const name of NAMES) {
    const added = addAgent(
      ws,
      {
        name,
        description: `Agente ${name} do teste real.`,
        instructions: INSTRUCTIONS[name],
        model: options.claudeModel,
      },
      ctx,
    )
    if (!added.ok) throw new Error(JSON.stringify(added.error))
    ws = added.value.workspace
    ids.push(added.value.item.id)
  }
  for (const [from, to] of [
    [0, 1],
    [1, 2],
  ] as const) {
    const linked = delegate(ws, ids[from] ?? '', ids[to] ?? '', ctx)
    if (!linked.ok) throw new Error(JSON.stringify(linked.error))
    ws = linked.value.workspace
  }
  const withOptions = setExportOptions(ws, {
    delegationMode: 'sessions',
    board: true,
    maxDepth: 4,
    sessionTimeoutMinutes: 10,
  })
  if (!withOptions.ok) throw new Error('options')
  const { files } = exportZip(withOptions.value, ['claude-code', 'codex'])

  const git = (...args: string[]): string => {
    const result = spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8' })
    if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`)
    return result.stdout
  }
  git('init', '-q', '-b', 'main')
  git('config', 'user.email', 'teste@agentis.test')
  git('config', 'user.name', 'Teste')
  git('config', 'commit.gpgsign', 'false')
  fs.writeFileSync(path.join(repo, 'bloqueado.txt'), 'reservado\n')
  fs.writeFileSync(path.join(repo, 'README.md'), '# repo de teste\n')
  writeFiles(repo, files)
  git('add', '-A')
  git('commit', '-q', '-m', 'inicial')
  const script = path.join(repo, '.agentis', 'bin', 'agentis.mjs')

  const run = (args: string[], env: Record<string, string> = {}) => {
    const clean: NodeJS.ProcessEnv = {}
    for (const [key, value] of Object.entries(process.env)) {
      if (
        key.startsWith('AGENTIS_') ||
        key.startsWith('CLAUDECODE') ||
        key.startsWith('CLAUDE_CODE')
      )
        continue
      clean[key] = value
    }
    const result = spawnSync(process.execPath, [script, ...args], {
      cwd: repo,
      env: { ...clean, ...env },
      encoding: 'utf8',
      timeout: 120000,
    })
    return { code: result.status ?? -1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
  }

  const configPath = path.join(repo, '.agentis', 'agentis.json')
  return {
    root,
    repo,
    script,
    git,
    run,
    events: () =>
      fs
        .readFileSync(path.join(repo, '.agentis', 'bus', 'events.jsonl'), 'utf8')
        .split('\n')
        .filter((line) => line.trim() !== '')
        .map((line) => JSON.parse(line) as Record<string, unknown>),
    patchConfig: (patch) => {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as AgentisConfig
      patch(config)
      fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`)
    },
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  }
}
