import { createHash } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildChainWorkspace, exportZip, writeFiles } from './helpers/workspaces'

const here = path.dirname(fileURLToPath(import.meta.url))
const FAKE_CLI = path.join(
  here,
  '..',
  '..',
  'packages',
  'runtime',
  'test',
  'helpers',
  'fakeCli.mjs',
)

const SESSION_A = 's-aaaaaaaaaaaaaaaa'
const SESSION_B = 's-bbbbbbbbbbbbbbbb'
const SESSION_C = 's-cccccccccccccccc'

interface Run {
  code: number
  stdout: string
  stderr: string
}

let root = ''
let repo = ''
let script = ''
let fakeEnv: Record<string, string> = {}
let configPath = ''
let home = ''

function cleanEnv(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('AGENTIS_') || key.startsWith('CLAUDE') || key.startsWith('CODEX_')) continue
    env[key] = value
  }
  if (home !== '') env['AGENTIS_HOME'] = home
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key]
    else env[key] = value
  }
  return env
}

function run(args: string[], env: Record<string, string | undefined> = {}, input = ''): Run {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: repo,
    env: cleanEnv(env),
    input,
    encoding: 'utf8',
    timeout: 120000,
  })
  return { code: result.status ?? -1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
}

function runAsync(args: string[], env: Record<string, string | undefined>): Promise<Run> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: repo,
      env: cleanEnv(env),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString('utf8')))
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString('utf8')))
    child.on('close', (code) => resolve({ code: code ?? -1, stdout, stderr }))
  })
}

function git(...args: string[]): string {
  const result = spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8' })
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`)
  return result.stdout
}

function as(session: string, agent: string): Record<string, string> {
  return { AGENTIS_SESSION: session, AGENTIS_AGENT: agent }
}

function editHook(file: string, env: Record<string, string>): Run {
  return run(
    ['guard', 'claude', 'pre-edit'],
    env,
    JSON.stringify({
      session_id: 'sess-claude',
      tool_name: 'Edit',
      tool_input: { file_path: file },
    }),
  )
}

function events(): Record<string, unknown>[] {
  const file = path.join(repo, '.agentis', 'bus', 'events.jsonl')
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line) as Record<string, unknown>)
}

function setDepth(depth: number): void {
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
    limites: { profundidade: number }
  }
  config.limites.profundidade = depth
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`)
  expect(run(['confiar']).code).toBe(0)
}

async function delegateAndFinish(task: string, extra: string[] = []): Promise<Run> {
  const key = createHash('sha256').update(fs.realpathSync(repo)).digest('hex').slice(0, 24)
  fs.mkdirSync(path.join(home, key), { recursive: true })
  fs.writeFileSync(path.join(home, key, 'ritmo.json'), '[]')
  const file = path.join(repo, '.agentis', 'tarefas', `t-${Math.random().toString(36).slice(2)}.md`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, task)
  const started = run(
    ['delegar', 'iniciar', 'orquestrador', '--raiz', '--arquivo', file, ...extra],
    fakeEnv,
  )
  expect(started.code).toBe(0)
  const id = /delegacao: (g-[a-z2-7]+)/.exec(started.stdout)?.[1] ?? ''
  expect(id).not.toBe('')
  const limit = Date.now() + 120000
  for (;;) {
    const waited = await runAsync(['delegar', 'esperar', id, '--segundos', '5'], fakeEnv)
    if (waited.code !== 20 || Date.now() > limit) return waited
  }
}

beforeAll(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agentis-e2e-')))
  repo = path.join(root, 'repo')
  home = path.join(root, 'home')
  fs.mkdirSync(home)
  fs.mkdirSync(repo)
  const ws = buildChainWorkspace({
    exportOptions: { delegationMode: 'sessions', board: true, maxDepth: 6 },
  })
  const { files } = exportZip(ws, ['claude-code', 'codex', 'cursor', 'gemini-cli'])
  git('init', '-q', '-b', 'main')
  git('config', 'user.email', 'teste@agentis.test')
  git('config', 'user.name', 'Teste')
  git('config', 'commit.gpgsign', 'false')
  for (const name of ['a', 'b', 'c']) {
    fs.mkdirSync(path.join(repo, 'src'), { recursive: true })
    fs.writeFileSync(path.join(repo, 'src', `${name}.ts`), `export const ${name} = 1\n`)
  }
  git('add', '-A')
  git('commit', '-q', '-m', 'inicial')
  writeFiles(repo, files)
  script = path.join(repo, '.agentis', 'bin', 'agentis.mjs')
  configPath = path.join(repo, '.agentis', 'agentis.json')
  const binDir = path.join(root, 'bin')
  const logDir = path.join(root, 'logs')
  fs.mkdirSync(binDir)
  fs.mkdirSync(logDir)
  for (const [name, tool] of [
    ['claude', 'claude'],
    ['codex', 'codex'],
  ] as const) {
    fs.writeFileSync(
      path.join(binDir, name),
      `#!/bin/sh\nexec "${process.execPath}" "${FAKE_CLI}" ${tool} "$@"\n`,
      { mode: 0o755 },
    )
  }
  fakeEnv = {
    PATH: `${binDir}${path.delimiter}${process.env['PATH'] ?? ''}`,
    FAKE_LOG_DIR: logDir,
    FAKE_AGENTIS: script,
  }
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

describe('zip gerado pelo código, num repositório git novo', () => {
  it('traz o runtime, o mapa do grafo e o ponto de entrada', () => {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
      modo: string
      quadro: boolean
      raizes: string[]
      limites: { profundidade: number }
      agentes: Record<string, { delega: string[] }>
    }
    expect(config.modo).toBe('sessoes')
    expect(config.quadro).toBe(true)
    expect(config.raizes).toEqual(['orquestrador'])
    expect(config.limites.profundidade).toBe(6)
    expect(config.agentes['revisor']?.delega.sort()).toEqual(['analista', 'redator'])
    for (const file of [
      '.agentis/bin/agentis.mjs',
      '.agentis/agentes/apoio.md',
      '.claude/agents/orquestrador.md',
      '.codex/agents/orquestrador.toml',
      '.agents/skills/agentis-orquestrador/SKILL.md',
    ]) {
      expect(fs.existsSync(path.join(repo, file)), file).toBe(true)
    }
  })

  it('doctor passa nos itens locais', () => {
    const result = run(['doctor', '--json'])
    expect(result.stderr).not.toContain('Error')
    const body = JSON.parse(result.stdout) as { itens: { estado: string; nome: string }[] }
    expect(body.itens.length).toBeGreaterThan(10)
    const failed = body.itens.filter((item) => item.estado !== 'ok' && item.estado !== 'aviso')
    expect(failed.map((item) => item.nome).filter((name) => !/^CLI /.test(name))).toEqual([])
  })

  it('alteração pré-existente é barrada até reconhecer', () => {
    fs.appendFileSync(path.join(repo, 'src', 'b.ts'), 'export const sujo = 1\n')
    const env = as(SESSION_A, 'orquestrador')
    expect(
      run(['guard', 'claude', 'session-start'], env, JSON.stringify({ session_id: 's1' })).code,
    ).toBe(0)
    const blocked = editHook('src/b.ts', env)
    expect(blocked.code).toBe(2)
    expect(blocked.stderr).toMatch(/já tinha alterações antes de você/i)
    expect(run(['claim', 'src/b.ts', '--reconhecer'], env).code).toBe(0)
    expect(editHook('src/b.ts', env).code).toBe(0)
    expect(events().some((event) => event['tipo'] === 'reconheceu')).toBe(true)
  })

  it('dois agentes concorrentes: o segundo é barrado pela reserva do primeiro', () => {
    const a = as(SESSION_A, 'orquestrador')
    const b = as(SESSION_B, 'revisor')
    expect(run(['claim', 'src/a.ts'], a).code).toBe(0)
    const blocked = editHook('src/a.ts', b)
    expect(blocked.code).toBe(2)
    expect(blocked.stderr).toContain('orquestrador')
    expect(run(['release'], a).code).toBe(0)
    expect(editHook('src/a.ts', b).code).toBe(0)
    run(['release'], b)
  })

  it('edição por shell é acusada na reconciliação', () => {
    run(['reconcile', '--final'], as(SESSION_A, 'orquestrador'))
    run(['reconcile', '--final'], as(SESSION_B, 'revisor'))
    const c = as(SESSION_C, 'orquestrador')
    expect(
      run(['guard', 'claude', 'session-start'], c, JSON.stringify({ session_id: 's3' })).code,
    ).toBe(0)
    fs.writeFileSync(path.join(repo, 'src', 'c.ts'), 'export const c = 99\n')
    const result = run(['reconcile', '--final', '--json'], c)
    expect(result.code).toBe(0)
    expect((JSON.parse(result.stdout) as { seus: string[] }).seus).toEqual(['src/c.ts'])
    const found = events().filter(
      (event) => event['tipo'] === 'aviso' && event['motivo'] === 'edicao-nao-anunciada',
    )
    expect(found).toHaveLength(1)
    expect(JSON.stringify(found)).toContain('src/c.ts')
  })

  it('delegar com CLI falso em 6 níveis conclui', async () => {
    const chain = ['revisor', 'redator', 'revisor', 'analista', 'apoio']
    const done = await delegateAndFinish(chain.map((slug) => `delegue: ${slug}`).join('\n'))
    expect(done.code).toBe(0)
    expect(done.stdout).not.toContain('recusou')
    const logs = fs
      .readdirSync(fakeEnv['FAKE_LOG_DIR'] ?? '')
      .sort()
      .map(
        (name) =>
          JSON.parse(fs.readFileSync(path.join(fakeEnv['FAKE_LOG_DIR'] ?? '', name), 'utf8')) as {
            env: Record<string, string>
          },
      )
    expect(logs.map((log) => log.env['AGENTIS_DEPTH'])).toEqual(['1', '2', '3', '4', '5', '6'])
    expect(logs.map((log) => log.env['AGENTIS_AGENT'])).toEqual([
      'orquestrador',
      'revisor',
      'redator',
      'revisor',
      'analista',
      'apoio',
    ])
  }, 150000)

  it('com profundidade 5, o sexto nível é recusado com 4', async () => {
    setDepth(5)
    const chain = ['revisor', 'redator', 'revisor', 'analista', 'apoio']
    const done = await delegateAndFinish(chain.map((slug) => `delegue: ${slug}`).join('\n'))
    expect(done.stdout).toContain('ok:analista|recusou:4')
  }, 150000)

  it('ciclo: a terceira entrada do mesmo agente é recusada', async () => {
    setDepth(10)
    fs.rmSync(fakeEnv['FAKE_LOG_DIR'] ?? '', { recursive: true, force: true })
    fs.mkdirSync(fakeEnv['FAKE_LOG_DIR'] ?? '')
    const chain = ['revisor', 'redator', 'revisor', 'redator', 'revisor']
    const done = await delegateAndFinish(chain.map((slug) => `delegue: ${slug}`).join('\n'))
    expect(done.stdout).toContain('recusou:4')
    const agents = fs
      .readdirSync(fakeEnv['FAKE_LOG_DIR'] ?? '')
      .sort()
      .map(
        (name) =>
          (
            JSON.parse(fs.readFileSync(path.join(fakeEnv['FAKE_LOG_DIR'] ?? '', name), 'utf8')) as {
              env: Record<string, string>
            }
          ).env['AGENTIS_AGENT'],
      )
    expect(agents).toEqual(['orquestrador', 'revisor', 'redator', 'revisor', 'redator'])
  }, 150000)
})
