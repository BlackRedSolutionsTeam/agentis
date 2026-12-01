import fs from 'node:fs'
import path from 'node:path'
import {
  findRoot,
  loadConfig,
  layoutOf,
  readJson,
  writeJsonAtomic,
  ensureDir,
  ensureLayout,
  TOOLS,
} from './root.mjs'
import { fail } from './output.mjs'
import { folderNameOf, randomId, sha1Hex } from './hash.mjs'
import { ancestorPids, pidAlive } from './processes.mjs'
import { readState } from './state.mjs'

export const SESSION_ID = /^s-[a-z2-7]{16}$/
export const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/

export function sessionDir(root, id) {
  return path.join(layoutOf(root).sessoes, folderNameOf(id))
}

function trustedFile(root, id) {
  return path.join(layoutOf(root).sessoesConfiaveis, folderNameOf(id), 'sessao.json')
}

function isAuthoritative(record) {
  return Boolean(record.delegacao || record.autoridade)
}

export function loadSession(root, id) {
  return readJson(trustedFile(root, id)) ?? readJson(path.join(sessionDir(root, id), 'sessao.json'))
}

export function saveSession(root, session) {
  const file = trustedFile(root, session.id)
  if (isAuthoritative(session) || fs.existsSync(file)) writeJsonAtomic(file, session)
  else writeJsonAtomic(path.join(sessionDir(root, session.id), 'sessao.json'), session)
}

function createExclusive(file, value) {
  ensureDir(path.dirname(file))
  const temp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
  fs.writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
  try {
    fs.linkSync(temp, file)
    return true
  } catch (error) {
    if (error.code === 'EEXIST') return false
    throw error
  } finally {
    fs.rmSync(temp, { force: true })
  }
}

export function writeAlias(root, externalId, sessionId) {
  writeJsonAtomic(path.join(sessionDir(root, externalId), 'alias.json'), { id: sessionId })
}

export function createSession(root, record) {
  const file = isAuthoritative(record)
    ? trustedFile(root, record.id)
    : path.join(sessionDir(root, record.id), 'sessao.json')
  return createExclusive(file, record)
}

function activeDir(root) {
  return path.join(layoutOf(root).run, 'ativas')
}

export function writeActiveHook(root, tool, sessionId, pid) {
  const file = path.join(activeDir(root), `${tool}-${sha1Hex(sessionId)}.json`)
  const current = readJson(file)
  if (current?.pid === pid && current?.sessao === sessionId) return
  writeJsonAtomic(file, { tool, sessao: sessionId, pid, ts: new Date().toISOString() })
}

export function findActiveHookSession(root) {
  let names
  try {
    names = fs.readdirSync(activeDir(root))
  } catch {
    return null
  }
  const live = []
  for (const name of names) {
    const record = readJson(path.join(activeDir(root), name))
    if (record?.sessao && pidAlive(record.pid)) live.push(record)
  }
  if (live.length === 0) return null
  const ancestors = ancestorPids()
  const match = live.find((record) => ancestors.has(record.pid))
  if (match) return match.sessao
  return live.length === 1 ? live[0].sessao : null
}

function readSessionDir(dir, into) {
  let names
  try {
    names = fs.readdirSync(dir)
  } catch {
    return
  }
  for (const name of names) {
    const record = readJson(path.join(dir, name, 'sessao.json'))
    if (record?.id && !into.has(record.id)) into.set(record.id, record)
  }
}

export function listSessions(root) {
  const found = new Map()
  const layout = layoutOf(root)
  readSessionDir(layout.sessoesConfiaveis, found)
  readSessionDir(layout.sessoes, found)
  return [...found.values()]
}

export function sessionAlive(session) {
  if (!session || session.status !== 'ativa') return false
  if (session.pid === null || session.pid === undefined) return true
  return pidAlive(session.pid)
}

export function markAbandoned(root, session) {
  if (session.status !== 'ativa') return session
  const updated = { ...session, status: 'abandonada', fim: new Date().toISOString() }
  saveSession(root, updated)
  return updated
}

export function refreshSession(root, session) {
  if (session.status === 'ativa' && session.pid && !pidAlive(session.pid)) {
    return markAbandoned(root, session)
  }
  return session
}

export function readCursor(root, id) {
  return readJson(path.join(sessionDir(root, id), 'cursor.json'), { seq: 0 }).seq ?? 0
}

export function writeCursor(root, id, seq) {
  writeJsonAtomic(path.join(sessionDir(root, id), 'cursor.json'), { seq })
}

function baseFile(root, id, chave) {
  return path.join(sessionDir(root, id), 'bases', `${sha1Hex(chave)}.json`)
}

export function readBase(root, id, chave) {
  return readJson(baseFile(root, id, chave))
}

export function writeBase(root, id, chave, base) {
  writeJsonAtomic(baseFile(root, id, chave), { ...base, ts: new Date().toISOString() })
}

export function readSnapshot(root, id) {
  return readJson(path.join(sessionDir(root, id), 'instantaneo.json'))
}

export function writeSnapshot(root, id, snapshot) {
  writeJsonAtomic(path.join(sessionDir(root, id), 'instantaneo.json'), snapshot)
}

export function readReported(root, id) {
  return readJson(path.join(sessionDir(root, id), 'reportados.json'), {})
}

export function writeReported(root, id, reported) {
  writeJsonAtomic(path.join(sessionDir(root, id), 'reportados.json'), reported)
}

function validTool(value, fallback) {
  return TOOLS.includes(value) || value === 'cli' ? value : fallback
}

export function openDispatches(state, sessionId) {
  return Object.entries(state.despachos)
    .filter(([, d]) => d.aberto && d.sessao === sessionId)
    .map(([id, d]) => ({ id, ...d }))
}

export function resolveAgent(state, session, options = {}) {
  const base = session.agente ?? null
  if (options.flag !== undefined) {
    const allowed = new Set([
      base ?? 'principal',
      ...openDispatches(state, session.id).map((d) => d.para),
    ])
    if (!allowed.has(options.flag)) {
      fail(
        2,
        `--agente ${options.flag} não é o agente desta sessão nem de um despacho aberto nela.`,
      )
    }
    return options.flag
  }
  if (options.hookAgent) return options.hookAgent
  const editing = openDispatches(state, session.id).filter((d) => d.edita)
  if (editing.length === 1) return editing[0].para
  return base ?? 'principal'
}

export function newTrace() {
  return randomId('t-', 16)
}

export function newSessionId() {
  return randomId('s-', 16)
}

export function sessionIdFromEnv(env, strict) {
  const value = env.AGENTIS_SESSION
  if (value === undefined || value === '') return null
  if (SESSION_ID.test(value)) return value
  if (strict) fail(2, 'AGENTIS_SESSION inválida: esperava s- e 16 caracteres a-z2-7.')
  return null
}

export function makeBaseContext(options = {}) {
  const env = options.env ?? process.env
  const cwd = options.cwd ?? process.cwd()
  const root = options.root ?? findRoot(cwd)
  const config = options.config ?? loadConfig(root)
  const layout = layoutOf(root)
  ensureLayout(layout)
  const envSession = sessionIdFromEnv(env, options.strict !== false)
  return { root, config, layout, env, cwd, fromEnv: envSession !== null, sessionId: envSession }
}

export function makeContext(options = {}) {
  const env = options.env ?? process.env
  const cwd = options.cwd ?? process.cwd()
  const root = options.root ?? findRoot(cwd)
  const config = options.config ?? loadConfig(root)
  const layout = layoutOf(root)
  ensureLayout(layout)
  const strict = options.strict !== false
  const prefix = options.prefix ?? 'cli'
  let sessionId = options.sessionId ?? sessionIdFromEnv(env, strict)
  if (!sessionId && !options.prefix) sessionId = findActiveHookSession(root)
  if (!sessionId) {
    const external = options.externalId ?? `${prefix}:${process.ppid}`
    sessionId = readJson(path.join(sessionDir(root, external), 'alias.json'))?.id ?? external
  }
  let session = loadSession(root, sessionId)
  const agentFromEnv = env.AGENTIS_AGENT && SLUG.test(env.AGENTIS_AGENT) ? env.AGENTIS_AGENT : null
  if (!session) {
    const record = {
      id: sessionId,
      trace:
        env.AGENTIS_TRACE && /^t-[a-z2-7]{16}$/.test(env.AGENTIS_TRACE)
          ? env.AGENTIS_TRACE
          : newTrace(),
      pai: null,
      agente: options.agentName ?? agentFromEnv,
      ferramenta: validTool(options.tool ?? env.AGENTIS_TOOL, 'cli'),
      profundidade: 1,
      pilha: (options.agentName ?? agentFromEnv) ? [options.agentName ?? agentFromEnv] : [],
      pid: options.pid ?? null,
      inicio: new Date().toISOString(),
      prazo: null,
      status: 'ativa',
      delegacao: null,
    }
    session = createSession(root, record) ? record : loadSession(root, sessionId)
  }
  const state = options.state ?? readState(root)
  const agente = resolveAgent(state, session, {
    flag: options.agentFlag,
    hookAgent: options.hookAgent,
  })
  return {
    root,
    config,
    layout,
    env,
    cwd,
    fromEnv: sessionIdFromEnv(env, false) === sessionId,
    sessionId,
    session,
    agente,
    ferramenta: session.ferramenta,
    hookAgent: options.hookAgent ?? null,
    origem: options.origem ?? 'cli',
    state,
  }
}

export function eventBase(ctx, extra = {}) {
  return {
    sessao: ctx.sessionId,
    trace: ctx.session.trace,
    agente: ctx.agente,
    ferramenta: ctx.ferramenta,
    origem: ctx.origem,
    ...extra,
  }
}
