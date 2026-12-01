import { createHash } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runtimeFiles } from '../../src/runtimeFiles'
import type { AgentisConfig, RuntimeTool } from '../../src/contract'

const here = path.dirname(fileURLToPath(import.meta.url))
export const FAKE_CLI = path.join(here, 'fakeCli.mjs')

export interface RunResult {
  code: number
  stdout: string
  stderr: string
}

export interface RunOptions {
  env?: Record<string, string | undefined>
  input?: string
  cwd?: string
}

export interface SandboxOptions {
  modo?: AgentisConfig['modo']
  quadro?: boolean
  tools?: RuntimeTool[]
  config?: Partial<AgentisConfig>
  commit?: boolean
}

export const SESSION_A = 's-aaaaaaaaaaaaaaaa'
export const SESSION_B = 's-bbbbbbbbbbbbbbbb'
export const SESSION_C = 's-cccccccccccccccc'

export function defaultConfig(overrides: Partial<AgentisConfig> = {}): AgentisConfig {
  const agentes: AgentisConfig['agentes'] = {}
  const chain = ['orquestrador', 'revisor', 'analista', 'apoio', 'quinto', 'sexto', 'setimo']
  chain.forEach((slug, index) => {
    agentes[slug] = {
      nome: slug,
      delega: chain[index + 1] ? [chain[index + 1] as string] : [],
      edita: true,
    }
  })
  agentes.redator = { nome: 'redator', delega: ['revisor'], edita: true }
  agentes.revisor = { nome: 'revisor', delega: ['analista', 'redator'], edita: true }
  agentes.leitor = { nome: 'leitor', delega: [], edita: false }
  agentes.orquestrador = { nome: 'orquestrador', delega: ['revisor', 'leitor'], edita: true }
  return {
    versao: 1,
    runtime: '1.0.0',
    workspace: 'teste',
    geradoPor: 'teste',
    modo: 'despacho-central',
    quadro: true,
    destinos: ['claude', 'codex'],
    ferramentaPadrao: 'claude',
    raizes: ['orquestrador'],
    agentes,
    limites: {
      profundidade: 5,
      repeticoesNaPilha: 2,
      despachosPorArvore: 20,
      sessoesVivas: 8,
      tempoPorDelegacaoMin: 15,
      esperaMaxSegundos: 110,
      respostaMaxCaracteres: 60000,
      reservaMin: 10,
    },
    sessoes: {
      comandosPermitidos: [],
      codexRedeNoSandbox: false,
      experimentais: false,
      claude: { orcamentoUsd: null },
      codex: { modelo: null, esforco: null },
    },
    ...overrides,
  }
}

export function cleanEnv(extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (key === 'AGENTIS_HOME') {
      env[key] = value
      continue
    }
    if (key.startsWith('AGENTIS_') || key.startsWith('CLAUDE') || key.startsWith('CODEX_')) continue
    env[key] = value
  }
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key]
    else env[key] = value
  }
  return env
}

export function git(dir: string, ...args: string[]): string {
  const result = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' })
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`)
  return result.stdout
}

export interface StatusBody {
  reservas: { caminho: string; sessao: string; expira: string }[]
  despachosAbertos: unknown[]
  delegacoes: unknown[]
  sessoes: unknown[]
}

export class Sandbox {
  readonly dir: string
  readonly script: string
  private readonly extraDirs: string[] = []

  constructor(dir: string) {
    this.dir = fs.realpathSync(dir)
    this.script = path.join(this.dir, '.agentis', 'bin', 'agentis.mjs')
  }

  path(...parts: string[]): string {
    return path.join(this.dir, ...parts)
  }

  trusted(...parts: string[]): string {
    const key = createHash('sha256').update(this.dir).digest('hex').slice(0, 24)
    return path.join(process.env.AGENTIS_HOME as string, key, ...parts)
  }

  trust(): void {
    this.run(['confiar'])
  }

  writeConfig(config: unknown): void {
    this.write('.agentis/agentis.json', `${JSON.stringify(config, null, 2)}\n`)
    this.trust()
  }

  write(relative: string, content: string): void {
    const target = this.path(relative)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, content)
  }

  read(relative: string): string {
    return fs.readFileSync(this.path(relative), 'utf8')
  }

  git(...args: string[]): string {
    return git(this.dir, ...args)
  }

  run(args: string[], options: RunOptions = {}): RunResult {
    const result = spawnSync(process.execPath, [this.script, ...args], {
      cwd: options.cwd ?? this.dir,
      env: cleanEnv(options.env),
      input: options.input ?? '',
      encoding: 'utf8',
      timeout: 120000,
    })
    return { code: result.status ?? -1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
  }

  runAsync(args: string[], options: RunOptions = {}): Promise<RunResult> {
    return new Promise((resolve) => {
      const child = spawn(process.execPath, [this.script, ...args], {
        cwd: options.cwd ?? this.dir,
        env: cleanEnv(options.env),
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString('utf8')))
      child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString('utf8')))
      child.on('close', (code) => resolve({ code: code ?? -1, stdout, stderr }))
      child.stdin.end(options.input ?? '')
    })
  }

  statusBody(env: Record<string, string | undefined> = {}): StatusBody {
    return JSON.parse(this.run(['status', '--json'], { env }).stdout) as StatusBody
  }

  as(
    session: string,
    extra: Record<string, string | undefined> = {},
  ): Record<string, string | undefined> {
    return { AGENTIS_SESSION: session, ...extra }
  }

  events(): Record<string, unknown>[] {
    const file = this.path('.agentis', 'bus', 'events.jsonl')
    if (!fs.existsSync(file)) return []
    return fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter((line) => line.trim() !== '')
      .flatMap((line) => {
        try {
          return [JSON.parse(line) as Record<string, unknown>]
        } catch {
          return []
        }
      })
  }

  eventsOf(tipo: string): Record<string, unknown>[] {
    return this.events().filter((event) => event.tipo === tipo)
  }

  appendRawEvent(event: Record<string, unknown>): void {
    const file = this.path('.agentis', 'bus', 'events.jsonl')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const last = this.events().at(-1)
    const seq = typeof last?.seq === 'number' ? last.seq + 1 : 1
    fs.appendFileSync(
      file,
      `${JSON.stringify({ v: 1, seq, ts: new Date().toISOString(), ...event })}\n`,
    )
  }

  installFakeCli(
    names: string[] = ['claude', 'codex', 'gemini', 'cursor-agent'],
  ): Record<string, string> {
    const binDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentis-bin-'))
    const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentis-log-'))
    this.extraDirs.push(binDir, logDir)
    for (const name of names) {
      const tool = name === 'cursor-agent' ? 'cursor' : name
      const file = path.join(binDir, name)
      fs.writeFileSync(file, `#!/bin/sh\nexec "${process.execPath}" "${FAKE_CLI}" ${tool} "$@"\n`, {
        mode: 0o755,
      })
    }
    return {
      PATH: `${binDir}${path.delimiter}${process.env.PATH ?? ''}`,
      FAKE_LOG_DIR: logDir,
      FAKE_AGENTIS: this.script,
    }
  }

  fakeLogs(env: Record<string, string>): Record<string, unknown>[] {
    const dir = env.FAKE_LOG_DIR as string
    return fs
      .readdirSync(dir)
      .sort()
      .map(
        (name) =>
          JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as Record<string, unknown>,
      )
  }

  cleanup(): void {
    spawnSync('pkill', ['-f', this.dir])
    fs.rmSync(path.dirname(this.trusted('x')), { recursive: true, force: true })
    for (const dir of [...this.extraDirs, this.dir])
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
}

export function createSandbox(options: SandboxOptions = {}): Sandbox {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentis-test-'))
  const box = new Sandbox(dir)
  const config = defaultConfig({
    modo: options.modo ?? 'despacho-central',
    quadro: options.quadro ?? true,
    ...options.config,
  })
  git(box.dir, 'init', '-q', '-b', 'main')
  git(box.dir, 'config', 'user.email', 'teste@agentis.test')
  git(box.dir, 'config', 'user.name', 'Teste')
  git(box.dir, 'config', 'commit.gpgsign', 'false')
  const files = runtimeFiles({
    board: config.quadro,
    sessions: config.modo === 'sessoes',
    tools: options.tools ?? ['claude', 'codex', 'cursor', 'gemini'],
  })
  for (const file of files) box.write(file.path, file.content)
  box.write('.agentis/agentis.json', `${JSON.stringify(config, null, 2)}\n`)
  box.write('src/a.ts', 'export const a = 1\n')
  box.write('src/b.ts', 'export const b = 2\n')
  if (options.commit !== false) {
    git(box.dir, 'add', '-A')
    git(box.dir, 'commit', '-q', '-m', 'inicial')
  }
  box.trust()
  return box
}
