import fs from 'node:fs'
import path from 'node:path'
import { findRoot } from './root.mjs'
import { hashFile } from './hash.mjs'
import { PathError, resolveProjectPath, isProtectedPath, keyOf } from './paths.mjs'
import {
  SESSION_ID,
  eventBase,
  makeContext,
  sessionDir,
  newSessionId,
  newTrace,
  createSession,
  readBase,
  readSnapshot,
  writeAlias,
  writeActiveHook,
  writeBase,
  writeSnapshot,
} from './session.mjs'
import { ensureBaseline, readBaseline, collectDirty, snapshotOf } from './baseline.mjs'
import { autoReserve, evaluate, reservationHolder } from './guard.mjs'
import { reconcile } from './reconcile.mjs'
import { extractPaths, readPaths, resolveSome } from './hookPaths.mjs'
import { logLine, sessionStart } from './hookContext.mjs'
import { publish, readState, transact } from './state.mjs'

export const HOOK_TOOLS = ['claude', 'codex', 'cursor', 'gemini']
export const HOOK_EVENTS = [
  'session-start',
  'pre-edit',
  'post-edit',
  'post-read',
  'post-shell',
  'turn-end',
  'subagent-stop',
  'session-end',
]
const MAX_STDIN = 1024 * 1024

const allow = (tool) =>
  tool === 'cursor'
    ? { code: 0, stdout: '{"permission":"allow"}\n', stderr: '' }
    : { code: 0, stdout: '', stderr: '' }

function block(tool, message) {
  if (tool === 'cursor') {
    const text = JSON.stringify({
      permission: 'deny',
      agent_message: message,
      user_message: message,
    })
    return { code: 2, stdout: `${text}\n`, stderr: '' }
  }
  return { code: 2, stdout: '', stderr: `${message}\n` }
}

const quiet = { code: 0, stdout: '', stderr: '' }

function preEdit(ctx, tool, payload) {
  const raw = extractPaths(tool, payload)
  if (raw.length === 0) return allow(tool)
  const resolved = []
  for (const input of raw) {
    try {
      resolved.push(resolveProjectPath(ctx.root, input))
    } catch (error) {
      if (!(error instanceof PathError)) throw error
      if (error.kind === 'outside') continue
      return block(tool, error.message)
    }
  }
  if (resolved.length === 0) return allow(tool)
  ensureBaseline(ctx)
  const view = { state: readState(ctx.root), baseline: readBaseline(ctx.root, ctx.sessionId) }
  const verdicts = resolved.map((rp) => ({ rp, verdict: evaluate(ctx, rp, view) }))
  const bad = verdicts.filter(({ verdict }) => verdict.codigo !== 0)
  if (bad.length > 0) return block(tool, bad.map(({ verdict }) => verdict.mensagem).join('\n'))
  const { conflict } = autoReserve(ctx, verdicts, ctx.config.limites.reservaMin)
  if (conflict) {
    const again = evaluate(ctx, conflict.rp, { state: conflict.state, baseline: view.baseline })
    return block(
      tool,
      again.codigo === 0 ? 'Outro agente reservou este arquivo agora.' : again.mensagem,
    )
  }
  return allow(tool)
}

function postEdit(ctx, tool, payload, log) {
  const resolved = resolveSome(ctx.root, extractPaths(tool, payload), log).filter(
    (rp) => !isProtectedPath(rp),
  )
  if (resolved.length === 0) return quiet
  const entries = resolved.map((rp) => {
    const base = readBase(ctx.root, ctx.sessionId, rp.chave)
    return { rp, antes: base?.hash ?? 'nao-verificavel', depois: hashFile(rp.absoluto) }
  })
  const expira = new Date(Date.now() + ctx.config.limites.reservaMin * 60000).toISOString()
  const { events } = transact(ctx.root, { sessao: ctx.sessionId }, (state, tx) => {
    tx.add({
      ...eventBase(ctx),
      tipo: 'alterou',
      arquivos: entries.map((e) => ({ caminho: e.rp.caminho, antes: e.antes, depois: e.depois })),
    })
    const mine = entries.filter((e) => state.reservas[e.rp.chave]?.sessao === ctx.sessionId)
    if (mine.length > 0) {
      tx.add({
        ...eventBase(ctx),
        tipo: 'reservou',
        arquivos: mine.map((e) => ({ caminho: e.rp.caminho, depois: e.depois })),
        expira,
      })
    }
  })
  const seq = events[0]?.seq ?? 0
  for (const e of entries) {
    writeBase(ctx.root, ctx.sessionId, e.rp.chave, {
      caminho: e.rp.caminho,
      hash: e.depois,
      origem: 'alterou',
      seq,
    })
  }
  return quiet
}

function postRead(ctx, tool, payload, log) {
  const resolved = resolveSome(ctx.root, readPaths(tool, payload), log).filter(
    (rp) => !isProtectedPath(rp),
  )
  const seq = readState(ctx.root).ultimoSeq
  for (const rp of resolved) {
    const existing = readBase(ctx.root, ctx.sessionId, rp.chave)
    writeBase(ctx.root, ctx.sessionId, rp.chave, {
      caminho: rp.caminho,
      hash: hashFile(rp.absoluto),
      origem: existing && existing.origem !== 'leu' ? existing.origem : 'leu',
      seq,
    })
  }
  return quiet
}

function postShell(ctx, tool, payload) {
  if (/^(apply_patch|mcp)/i.test(String(payload.tool_name ?? ''))) return quiet
  const baseline = ensureBaseline(ctx)
  if (!baseline?.git) return quiet
  const dirty = collectDirty(ctx.root) ?? {}
  const snapshot = readSnapshot(ctx.root, ctx.sessionId)?.arquivos ?? snapshotOf(baseline.arquivos)
  const changed = []
  for (const [chave, file] of Object.entries(dirty)) {
    if (snapshot[chave]?.hash !== file.hash) changed.push(file)
  }
  for (const [chave, old] of Object.entries(snapshot)) {
    if (dirty[chave]) continue
    const absolute = path.join(ctx.root, old.caminho)
    const hash = hashFile(absolute)
    if (hash !== old.hash) changed.push({ caminho: old.caminho, hash })
  }
  const state = readState(ctx.root)
  const conflicts = []
  for (const file of changed) {
    const holder = reservationHolder(
      ctx.root,
      state,
      keyOf(file.caminho),
      ctx.sessionId,
      ctx.hookAgent,
    )
    if (holder) conflicts.push({ file, holder })
  }
  for (const { file, holder } of conflicts) {
    publish(
      ctx.root,
      {
        ...eventBase(ctx),
        origem: 'pos-comando',
        tipo: 'aviso',
        motivo: 'mudou-arquivo-reservado',
        resumo: `Um comando de shell mudou ${file.caminho}, reservado por ${holder.agente ?? holder.sessao}.`,
        arquivos: [{ caminho: file.caminho, depois: file.hash }],
      },
      { sessao: ctx.sessionId },
    )
  }
  reconcile({ ...ctx, origem: 'pos-comando' }, { dirty })
  const heldBack = new Set(conflicts.map(({ file }) => file.caminho))
  for (const file of changed) {
    if (heldBack.has(file.caminho) || !file.hash) continue
    const chave = keyOf(file.caminho)
    const own = readBase(ctx.root, ctx.sessionId, chave)
    if (own?.hash === file.hash) continue
    const others = (state.ultimasAlteracoes[chave] ?? []).some(
      (item) => item.sessao !== ctx.sessionId && item.seq > (own?.seq ?? 0),
    )
    if (others) continue
    writeBase(ctx.root, ctx.sessionId, chave, {
      caminho: file.caminho,
      hash: file.hash,
      origem: 'comando',
      seq: state.ultimoSeq,
    })
  }
  writeSnapshot(ctx.root, ctx.sessionId, {
    ts: new Date().toISOString(),
    arquivos: snapshotOf(dirty),
  })
  if (conflicts.length > 0 && tool !== 'cursor') {
    const first = conflicts[0]
    const reason = `Seu comando mudou ${first.file.caminho}, reservado por ${first.holder.agente ?? first.holder.sessao}. Avise com post pergunta ou desfaça só a sua parte.`
    return { code: 0, stdout: `${JSON.stringify({ decision: 'block', reason })}\n`, stderr: '' }
  }
  return quiet
}

function subagentStop(ctx, payload) {
  const agent = typeof payload.agent_type === 'string' ? payload.agent_type : null
  if (!agent) return quiet
  transact(ctx.root, { sessao: ctx.sessionId }, (state, tx) => {
    const held = Object.values(state.reservas).filter(
      (r) => r.sessao === ctx.sessionId && r.agente === agent,
    )
    for (let index = 0; index < held.length; index += 50) {
      tx.add({
        ...eventBase(ctx),
        agente: agent,
        tipo: 'liberou',
        arquivos: held.slice(index, index + 50).map((r) => ({ caminho: r.caminho })),
      })
    }
    tx.add({
      ...eventBase(ctx),
      agente: agent,
      tipo: 'terminou',
      resumo: `O sub-agente ${agent} terminou.`,
    })
  })
  return quiet
}

export function parseHookInput(text) {
  if (text.trim() === '') return {}
  const value = JSON.parse(text)
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new Error('esperava um objeto JSON')
  return value
}

function unavailable(error) {
  return `Quadro indisponível: ${error.message}. Rode node .agentis/bin/agentis.mjs doctor.`
}

export function runHook(tool, event, input, io = {}) {
  const cwd = io.cwd ?? process.cwd()
  if (!HOOK_TOOLS.includes(tool) || !HOOK_EVENTS.includes(event)) {
    return {
      code: 2,
      stdout: '',
      stderr: `Uso: guard <${HOOK_TOOLS.join('|')}> <${HOOK_EVENTS.join('|')}>\n`,
    }
  }
  if (!/^\d+$/.test(process.env.AGENTIS_LOCK_WAIT_MS ?? ''))
    process.env.AGENTIS_LOCK_WAIT_MS = '3000'
  const strictEvent = event === 'pre-edit'
  let payload
  let root = null
  const log = (text) => {
    if (root) logLine(root, `[${tool} ${event}] ${text}`)
  }
  try {
    if (input.tooBig) throw new Error('entrada do gancho passa de 1 MiB')
    payload = parseHookInput(input.text)
  } catch (error) {
    if (strictEvent) {
      return block(
        tool,
        `Quadro indisponível: entrada do gancho ilegível (${error.message}). Rode node .agentis/bin/agentis.mjs doctor.`,
      )
    }
    try {
      root = findRoot(cwd)
    } catch {
      return quiet
    }
    log(`entrada ilegível: ${error.message}`)
    return quiet
  }
  if (
    tool === 'cursor' &&
    strictEvent &&
    !/write|edit|replace|patch|delete|create/i.test(String(payload.tool_name ?? ''))
  ) {
    return allow(tool)
  }
  try {
    const where = typeof payload.cwd === 'string' && fs.existsSync(payload.cwd) ? payload.cwd : cwd
    root = findRoot(where)
    const externalId = `${tool}:${payload.session_id ?? payload.conversation_id ?? 'sem-id'}`
    const envId = process.env.AGENTIS_SESSION
    if (envId && !SESSION_ID.test(envId)) log('AGENTIS_SESSION inválida ignorada')
    if (event === 'session-start' && tool === 'claude' && !SESSION_ID.test(envId ?? '')) {
      const record = {
        id: newSessionId(),
        trace: newTrace(),
        pai: null,
        agente: typeof payload.agent_type === 'string' ? payload.agent_type : null,
        ferramenta: 'claude',
        profundidade: 1,
        pilha: [],
        pid: null,
        inicio: new Date().toISOString(),
        prazo: null,
        status: 'ativa',
        delegacao: null,
        autoridade: true,
      }
      if (!fs.existsSync(path.join(sessionDir(root, externalId), 'alias.json'))) {
        createSession(root, record)
        writeAlias(root, externalId, record.id)
      }
    }
    const ctx = makeContext({
      root,
      cwd: where,
      origem: 'gancho',
      prefix: tool,
      tool,
      externalId,
      hookAgent: typeof payload.agent_type === 'string' ? payload.agent_type : undefined,
      strict: false,
    })
    if (tool !== 'claude' && !process.env.AGENTIS_SESSION && ctx.session?.status === 'ativa') {
      writeActiveHook(root, tool, ctx.sessionId, process.ppid)
    }
    if (!ctx.config.quadro && event !== 'session-start') return strictEvent ? allow(tool) : quiet
    switch (event) {
      case 'session-start':
        return sessionStart(ctx, tool, payload, externalId)
      case 'pre-edit':
        return preEdit(ctx, tool, payload)
      case 'post-edit':
        return postEdit(ctx, tool, payload, log)
      case 'post-read':
        return postRead(ctx, tool, payload, log)
      case 'post-shell':
        return postShell(ctx, tool, payload)
      case 'turn-end':
        reconcile(ctx, {})
        return quiet
      case 'subagent-stop':
        return subagentStop(ctx, payload)
      default:
        reconcile(ctx, { final: true, resumo: 'Sessão encerrada.' })
        return quiet
    }
  } catch (error) {
    if (strictEvent) return block(tool, unavailable(error))
    log(`erro: ${error.message}`)
    return quiet
  }
}

export function readHookStdin(limit = MAX_STDIN) {
  const chunks = []
  let total = 0
  const buffer = Buffer.alloc(65536)
  for (;;) {
    let read
    try {
      read = fs.readSync(0, buffer, 0, buffer.length, null)
    } catch (error) {
      if (error.code === 'EOF') break
      if (error.code === 'EAGAIN') continue
      break
    }
    if (read === 0) break
    total += read
    if (total > limit) return { text: '', tooBig: true }
    chunks.push(Buffer.from(buffer.subarray(0, read)))
  }
  return { text: Buffer.concat(chunks).toString('utf8'), tooBig: false }
}
