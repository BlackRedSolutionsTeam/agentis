import { createHash } from 'node:crypto'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { makeRealRepo, setAgentTool, type RealRepo } from './helpers/realRepo'

const real = process.env['AGENTIS_TESTE_REAL'] === '1'
const OTHER_SESSION = 's-tttttttttttttttt'
const repos: RealRepo[] = []

afterAll(() => {
  for (const repo of repos) repo.cleanup()
})

interface Chain {
  repo: RealRepo
  seconds: number
  stdout: string
  costs: number[]
}

interface SessionRecord {
  agente: string
  ferramenta: string
  profundidade: number
  pilha: string[]
}

function sessionFiles(repo: RealRepo): SessionRecord[] {
  const key = createHash('sha256').update(fs.realpathSync(repo.repo)).digest('hex').slice(0, 24)
  const base = process.env['AGENTIS_HOME'] ?? path.join(os.homedir(), '.agentis')
  const dir = path.join(base, key, 'sessoes')
  return fs
    .readdirSync(dir)
    .filter((name) => name !== OTHER_SESSION && fs.existsSync(path.join(dir, name, 'sessao.json')))
    .map(
      (name) =>
        JSON.parse(fs.readFileSync(path.join(dir, name, 'sessao.json'), 'utf8')) as SessionRecord,
    )
}

function claudeCosts(repo: RealRepo): number[] {
  const logs = path.join(repo.repo, '.agentis', 'logs')
  const costs: number[] = []
  for (const trace of fs.readdirSync(logs)) {
    for (const name of fs.readdirSync(path.join(logs, trace))) {
      const text = fs.readFileSync(path.join(logs, trace, name), 'utf8')
      const match = /"total_cost_usd":\s*([0-9.e-]+)/.exec(text)
      if (match?.[1] !== undefined) costs.push(Number(match[1]))
    }
  }
  return costs
}

function runChain(setup: (repo: RealRepo) => void, tool: 'claude' | 'codex'): Chain {
  const repo = makeRealRepo({ claudeModel: 'haiku' })
  repos.push(repo)
  setup(repo)
  const reserved = repo.run(['claim', 'bloqueado.txt', '--minutos', '60'], {
    AGENTIS_SESSION: OTHER_SESSION,
    AGENTIS_AGENT: 'teste',
  })
  expect(reserved.code).toBe(0)
  fs.mkdirSync(path.join(repo.repo, '.agentis', 'tarefas'), { recursive: true })
  fs.writeFileSync(
    path.join(repo.repo, '.agentis', 'tarefas', 'inicio.md'),
    'Execute o seu papel conforme as suas instruções.\n',
  )
  const started = Date.now()
  const begun = repo.run([
    'delegar',
    'iniciar',
    'orquestrador',
    '--raiz',
    '--arquivo',
    '.agentis/tarefas/inicio.md',
    '--ferramenta',
    tool,
  ])
  expect(begun.code).toBe(0)
  const id = /delegacao: (g-[a-z2-7]+)/.exec(begun.stdout)?.[1] ?? ''
  let stdout: string
  for (;;) {
    const waited = repo.run(['delegar', 'esperar', id, '--segundos', '30'])
    if (waited.code !== 20 || Date.now() - started > 600000) {
      expect(waited.code).toBe(0)
      stdout = waited.stdout
      break
    }
  }
  return { repo, seconds: (Date.now() - started) / 1000, stdout, costs: claudeCosts(repo) }
}

function expectChainProof(chain: Chain, tools: string[]): void {
  const { repo } = chain
  for (const name of ['orquestrador', 'ajudante', 'neto']) {
    expect(fs.existsSync(path.join(repo.repo, `saida-${name}.txt`)), name).toBe(true)
  }
  expect(fs.readFileSync(path.join(repo.repo, 'bloqueado.txt'), 'utf8')).toBe('reservado\n')
  const sessions = sessionFiles(repo).sort((a, b) => a.profundidade - b.profundidade)
  expect(sessions.map((session) => session.profundidade)).toEqual([1, 2, 3])
  expect(sessions.map((session) => session.ferramenta)).toEqual(tools)
  expect(sessions[2]?.pilha).toEqual(['orquestrador', 'ajudante', 'neto'])
  const events = repo.events()
  for (const type of ['despacho', 'comecou', 'terminou']) {
    expect(events.filter((event) => event['tipo'] === type).length, type).toBeGreaterThanOrEqual(3)
  }
  expect(events.some((event) => event['tipo'] === 'reservou')).toBe(true)
  expect(chain.stdout.toLowerCase()).toMatch(/bloquead|reservad/)
}

describe.skipIf(!real)('CLIs reais', () => {
  it('Claude (haiku): sessão -> delegar -> neta, com a guarda bloqueando o arquivo reservado', () => {
    const chain = runChain((repo) => {
      repo.patchConfig((config) => {
        config.sessoes.claude.orcamentoUsd = 0.2
      })
    }, 'claude')
    expectChainProof(chain, ['claude', 'claude', 'claude'])
    expect(chain.costs.length).toBe(3)
    for (const cost of chain.costs) expect(cost).toBeLessThanOrEqual(0.2)
    process.stdout.write(
      `claude: ${chain.seconds}s, custo ${chain.costs.reduce((a, b) => a + b, 0).toFixed(4)} USD\n`,
    )
  }, 700000)

  it('Codex (modelo rápido, esforço baixo): a mesma prova, só protocolo e MCP', () => {
    const model = process.env['AGENTIS_CODEX_MODEL'] ?? 'gpt-6-luna'
    const chain = runChain((repo) => {
      repo.patchConfig((config) => {
        config.ferramentaPadrao = 'codex'
        config.sessoes.codex.modelo = model
        config.sessoes.codex.esforco = 'low'
      })
    }, 'codex')
    expectChainProof(chain, ['codex', 'codex', 'codex'])
    process.stdout.write(`codex: ${chain.seconds}s\n`)
  }, 700000)

  it('cadeia mista Claude -> Codex -> Claude no mesmo quadro', () => {
    const model = process.env['AGENTIS_CODEX_MODEL'] ?? 'gpt-6-luna'
    const chain = runChain((repo) => {
      repo.patchConfig((config) => {
        config.sessoes.claude.orcamentoUsd = 0.2
        config.sessoes.codex.modelo = model
        config.sessoes.codex.esforco = 'low'
        setAgentTool(config, 'ajudante', 'codex')
        setAgentTool(config, 'neto', 'claude')
      })
    }, 'claude')
    expectChainProof(chain, ['claude', 'codex', 'claude'])
    expect(chain.costs.length).toBe(2)
    process.stdout.write(`misto: ${chain.seconds}s, custo claude ${chain.costs.join(' + ')} USD\n`)
  }, 700000)
})
