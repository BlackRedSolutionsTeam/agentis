import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { sha256Hex } from './hash.mjs'
import { gitTopLevel } from './git.mjs'
import { fail } from './output.mjs'

export const RUNTIME_VERSION = '1.0.0'

const LIMIT_RULES = {
  profundidade: [2, 10, 5],
  despachosPorArvore: [1, 40, 20],
  sessoesVivas: [1, 16, 8],
  tempoPorDelegacaoMin: [1, 60, 15],
  esperaMaxSegundos: [1, 110, 110],
  respostaMaxCaracteres: [1000, 60000, 60000],
  reservaMin: [1, 60, 10],
}

export const TOOLS = ['claude', 'codex', 'cursor', 'gemini']

export function isSafeCommand(value) {
  if (typeof value !== 'string') return false
  const text = value.trim()
  if (text.length === 0 || text.length > 200) return false
  if (/^[*\s]+$/.test(text) || text.startsWith('*')) return false
  return ![...text].some((char) => char === '(' || char === ')' || char.charCodeAt(0) < 32)
}

export function clamp(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.trunc(value)))
}

export function trustedDir(root) {
  const base = process.env.AGENTIS_HOME || path.join(os.homedir(), '.agentis')
  let real
  try {
    real = fs.realpathSync(root)
  } catch {
    real = root
  }
  return path.join(base, sha256Hex(real).slice(0, 24))
}

export function layoutOf(root) {
  const trusted = trustedDir(root)
  const agentis = path.join(root, '.agentis')
  const bus = path.join(agentis, 'bus')
  const run = path.join(agentis, 'run')
  return {
    root,
    agentis,
    bin: path.join(agentis, 'bin'),
    lib: path.join(agentis, 'lib'),
    config: path.join(agentis, 'config'),
    personas: path.join(agentis, 'agentes'),
    backup: path.join(agentis, 'backup'),
    manifesto: path.join(agentis, 'manifesto.json'),
    agentisJson: path.join(agentis, 'agentis.json'),
    bus,
    events: path.join(bus, 'events.jsonl'),
    estado: path.join(bus, 'estado.json'),
    lock: path.join(bus, 'lock.d'),
    run,
    sessoes: path.join(run, 'sessoes'),
    pedidos: path.join(run, 'pedidos'),
    confiavel: trusted,
    sessoesConfiaveis: path.join(trusted, 'sessoes'),
    delegacoes: path.join(trusted, 'delegacoes'),
    claudeRun: path.join(trusted, 'claude'),
    ferramentas: path.join(trusted, 'ferramentas.json'),
    ritmo: path.join(trusted, 'ritmo.json'),
    confianca: path.join(trusted, 'confianca.json'),
    logs: path.join(agentis, 'logs'),
    tarefas: path.join(agentis, 'tarefas'),
  }
}

export function findRoot(cwd) {
  const top = gitTopLevel(cwd)
  if (top && fs.existsSync(path.join(top, '.agentis', 'agentis.json'))) return top
  let dir = path.resolve(cwd)
  for (;;) {
    if (fs.existsSync(path.join(dir, '.agentis', 'agentis.json'))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return fail(2, `Não achei .agentis/agentis.json a partir de ${cwd}`)
}

export function loadConfig(root) {
  const file = layoutOf(root).agentisJson
  let raw
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  } catch (error) {
    return fail(2, `.agentis/agentis.json inválido: ${error.message}`)
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return fail(2, '.agentis/agentis.json inválido: esperava um objeto')
  }
  if (typeof raw.versao === 'number' && raw.versao > 1) {
    return fail(2, 'agentis.json é de uma versão mais nova: exporte de novo com o Agentis atual')
  }
  const limites = {}
  for (const [key, [min, max, fallback]] of Object.entries(LIMIT_RULES)) {
    limites[key] = clamp(raw.limites?.[key], min, max, fallback)
  }
  limites.repeticoesNaPilha = 2
  const sessoes = raw.sessoes ?? {}
  const agentes = {}
  for (const [slug, agente] of Object.entries(raw.agentes ?? {})) {
    agentes[slug] = {
      nome: typeof agente?.nome === 'string' ? agente.nome : slug,
      delega: Array.isArray(agente?.delega)
        ? agente.delega.filter((s) => typeof s === 'string')
        : [],
      edita: agente?.edita !== false,
      ferramenta: TOOLS.includes(agente?.ferramenta) ? agente.ferramenta : undefined,
    }
  }
  const destinos = Array.isArray(raw.destinos) ? raw.destinos.filter((t) => TOOLS.includes(t)) : []
  return {
    versao: 1,
    runtime: typeof raw.runtime === 'string' ? raw.runtime : RUNTIME_VERSION,
    workspace: typeof raw.workspace === 'string' ? raw.workspace : '',
    modo: raw.modo === 'sessoes' ? 'sessoes' : 'despacho-central',
    quadro: raw.quadro !== false,
    destinos,
    ferramentaPadrao: TOOLS.includes(raw.ferramentaPadrao)
      ? raw.ferramentaPadrao
      : (destinos[0] ?? 'claude'),
    raizes: Array.isArray(raw.raizes) ? raw.raizes.filter((s) => typeof s === 'string') : [],
    agentes,
    limites,
    sessoes: {
      comandosPermitidos: Array.isArray(sessoes.comandosPermitidos)
        ? sessoes.comandosPermitidos.filter(isSafeCommand)
        : [],
      codexRedeNoSandbox: sessoes.codexRedeNoSandbox === true,
      experimentais: sessoes.experimentais === true,
      claude: {
        orcamentoUsd:
          typeof sessoes.claude?.orcamentoUsd === 'number' ? sessoes.claude.orcamentoUsd : null,
      },
      codex: {
        modelo: typeof sessoes.codex?.modelo === 'string' ? sessoes.codex.modelo : null,
        esforco: ['low', 'medium', 'high'].includes(sessoes.codex?.esforco)
          ? sessoes.codex.esforco
          : null,
      },
    },
  }
}

export function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

export function ensureDir(dir) {
  const missing = []
  let current = dir
  while (!fs.existsSync(current)) {
    missing.push(current)
    const parent = path.dirname(current)
    if (parent === current) break
    current = parent
  }
  for (const target of missing.reverse()) {
    try {
      fs.mkdirSync(target, { mode: 0o700 })
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }
    if (process.platform !== 'win32') fs.chmodSync(target, 0o700)
  }
}

export function writeFileAtomic(file, text, mode = 0o600) {
  ensureDir(path.dirname(file))
  const temp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
  fs.writeFileSync(temp, text, { mode })
  for (let attempt = 0; ; attempt += 1) {
    try {
      fs.renameSync(temp, file)
      return
    } catch (error) {
      const transient = ['EPERM', 'EBUSY', 'EACCES'].includes(error.code)
      if (!transient || attempt >= 20) {
        fs.rmSync(temp, { force: true })
        throw error
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25)
    }
  }
}

export function writeJsonAtomic(file, value) {
  writeFileAtomic(file, `${JSON.stringify(value, null, 2)}\n`)
}

export function ensureLayout(layout) {
  for (const dir of [layout.bus, layout.sessoes, layout.logs, layout.tarefas]) {
    ensureDir(dir)
  }
  try {
    ensureDir(layout.sessoesConfiaveis)
    ensureDir(layout.delegacoes)
  } catch {
    return
  }
}
