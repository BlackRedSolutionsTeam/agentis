import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { findRoot, loadConfig, layoutOf, readJson, writeFileAtomic, ensureDir } from './root.mjs'
import { redact } from './redact.mjs'
import { killTree, pidAlive, sleep } from './processes.mjs'
import { loadSession, makeContext, saveSession } from './session.mjs'
import { ensureBaseline } from './baseline.mjs'
import { reconcile } from './reconcile.mjs'
import { publish, readState } from './state.mjs'
import { delegationDir, readDelegation, writeDelegation } from './delegate.mjs'
import { relayRequests } from './relay.mjs'
import {
  buildInvocation,
  buildPrompt,
  parseResponse,
  resolveBinary,
  EXECUTABLES,
} from './tools.mjs'

const MAX_LOG = 5 * 1024 * 1024
const MAX_RESPONSE = 1024 * 1024
const POLL_MS = 2000

function collector() {
  let size = 0
  let cut = false
  const parts = []
  return {
    push(chunk) {
      if (size >= MAX_LOG) {
        cut = true
        return
      }
      const room = MAX_LOG - size
      const part = chunk.length > room ? chunk.subarray(0, room) : chunk
      if (part.length < chunk.length) cut = true
      parts.push(part)
      size += part.length
    },
    text() {
      return Buffer.concat(parts).toString('utf8') + (cut ? '\n[log cortado em 5 MiB]' : '')
    },
  }
}

function childEnvironment(estado, session, deadline) {
  const env = {}
  for (const [key, value] of Object.entries(process.env)) {
    if ((!key.startsWith('AGENTIS_') || key === 'AGENTIS_HOME') && value !== undefined)
      env[key] = value
  }
  const added = {
    AGENTIS_SESSION: session.id,
    AGENTIS_PARENT_SESSION: estado.sessaoPai ?? '',
    AGENTIS_TRACE: session.trace,
    AGENTIS_AGENT: estado.para,
    AGENTIS_TOOL: estado.ferramenta,
    AGENTIS_DELEGATION: estado.id,
    AGENTIS_DEPTH: String(session.profundidade),
    AGENTIS_STACK: session.pilha.join(','),
    AGENTIS_DEADLINE: deadline,
  }
  return { env: { ...env, ...added }, added }
}

function parentGone(root, estado) {
  if (!estado.sessaoPai) return false
  const parent = loadSession(root, estado.sessaoPai)
  if (!parent) return false
  if (parent.status === 'encerrada' || parent.status === 'abandonada') return true
  if (parent.pid && !pidAlive(parent.pid)) return true
  if (parent.delegacao) {
    const parentState = readJson(path.join(delegationDir(root, parent.delegacao), 'estado.json'))
    if (parentState) {
      if (parentState.status !== 'rodando') return true
      if (parentState.pidSupervisor && !pidAlive(parentState.pidSupervisor)) return true
    }
  }
  return false
}

export async function runSupervisor(gid, cwd = process.cwd()) {
  const root = findRoot(cwd)
  const config = loadConfig(root)
  const layout = layoutOf(root)
  let estado = readDelegation(root, gid)
  if (estado.status !== 'rodando' || (estado.pidSupervisor && pidAlive(estado.pidSupervisor)))
    return 2
  const session = loadSession(root, estado.sessaoFilha)
  if (!session || session.delegacao !== gid) return 2
  const started = Date.now()
  estado = { ...estado, pidSupervisor: process.pid }
  writeDelegation(root, estado)
  const dir = delegationDir(root, gid)
  const logFile = path.join(layout.logs, estado.trace, `${gid}-${estado.para}.log`)
  estado.log = logFile
  const tool = estado.ferramenta

  const ctx = makeContext({
    root,
    config,
    sessionId: estado.sessaoFilha,
    origem: 'supervisor',
    tool,
    strict: false,
  })
  ensureBaseline(ctx)

  const { env, added } = childEnvironment(estado, session, estado.prazo)
  const outputFile = path.join(dir, 'resposta.txt')
  const taskFile = path.join(dir, 'tarefa.md')
  const tarefa = fs.readFileSync(taskFile, 'utf8')
  let persona = ''
  if (tool !== 'claude') {
    try {
      persona = fs.readFileSync(path.join(layout.personas, `${estado.para}.md`), 'utf8')
    } catch {
      persona = ''
    }
  }
  const prompt = buildPrompt({
    persona,
    sessao: session.id,
    agente: estado.para,
    de: estado.de,
    seq: readState(root).ultimoSeq,
    delega: (config.agentes[estado.para]?.delega ?? []).map((slug) => ({
      slug,
      nome: config.agentes[slug]?.nome ?? slug,
    })),
    tarefa,
  })

  let reason = null
  let message = null
  let child = null
  const out = collector()
  const err = collector()
  let exitInfo = { exitCode: null, signal: null }

  const invocation = buildInvocation(tool, {
    root,
    config,
    para: estado.para,
    gid,
    taskFile,
    outputFile,
    git: true,
  })
  const binary = resolveBinary(EXECUTABLES[tool], process.env)

  const stop = async (why, text) => {
    if (reason) return
    reason = why
    message = text
    if (child?.pid) await killTree(child.pid)
  }

  const onSignal = () => {
    void stop('cancelada', 'O supervisor recebeu um sinal de encerramento.')
  }
  for (const name of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(name, onSignal)

  const finished = new Promise((resolve) => {
    if (!binary) {
      reason = 'falhou'
      message = `A ferramenta ${EXECUTABLES[tool]} não está no PATH do supervisor.`
      resolve()
      return
    }
    child = spawn(binary.bin, [...binary.prefix, ...invocation.args], {
      cwd: root,
      env: { ...env, ...invocation.env },
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
      windowsHide: true,
    })
    child.on('error', (error) => {
      reason ??= 'falhou'
      message ??= `Não consegui abrir ${EXECUTABLES[tool]}: ${error.message}`
      resolve()
    })
    child.stdout.on('data', (chunk) => out.push(chunk))
    child.stderr.on('data', (chunk) => err.push(chunk))
    child.stdin.on('error', () => undefined)
    child.on('close', (exitCode, signal) => {
      exitInfo = { exitCode, signal }
      resolve()
    })
    child.stdin.end(prompt)
    writeDelegation(root, { ...estado, pidFilho: child.pid })
    const record = loadSession(root, session.id)
    if (record) saveSession(root, { ...record, pid: child.pid })
  })

  let done = false
  const relay = setInterval(() => {
    try {
      relayRequests(root, config, session)
    } catch (error) {
      process.stderr.write(`repasse de sessões falhou: ${error.message}\n`)
    }
  }, 500)
  void (async () => {
    while (!reason && !done) {
      await sleep(POLL_MS)
      if (reason || !child) return
      const current = readJson(path.join(dir, 'estado.json'))
      if (current?.cancelar) await stop('cancelada', 'Cancelada por pedido.')
      else if (Date.now() > new Date(estado.prazo).getTime()) {
        await stop('tempo-esgotado', 'O prazo da delegação venceu e a sessão foi encerrada.')
      } else if (parentGone(root, estado)) {
        await stop('cancelada', 'pai-terminou: a sessão que pediu esta delegação terminou.')
      }
    }
  })()

  await finished
  done = true
  clearInterval(relay)
  for (const name of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.off(name, onSignal)

  let status = reason
  let code = { falhou: 1, 'tempo-esgotado': 5, cancelada: 8 }[reason] ?? null
  let answer = ''
  if (!reason) {
    const result = parseResponse(tool, {
      exitCode: exitInfo.exitCode,
      stdout: out.text(),
      stderr: err.text(),
      outputFile,
    })
    if (result.ok) {
      status = 'concluida'
      code = 0
      answer = result.text
    } else {
      status = 'falhou'
      code = 1
      message = redact(result.message)
    }
  }
  if (status === 'concluida') {
    writeFileAtomic(outputFile, answer.slice(0, MAX_RESPONSE))
  }

  ensureDir(path.dirname(logFile))
  const logText = [
    `delegacao: ${gid}`,
    `argv: ${[invocation.name, ...invocation.args].map((a) => (a.includes(' ') ? JSON.stringify(a) : a)).join(' ')}`,
    ...Object.entries(added).map(([key, value]) => `${key}=${value}`),
    `duracao_ms: ${Date.now() - started}`,
    `codigo: ${exitInfo.exitCode ?? ''} sinal: ${exitInfo.signal ?? ''}`,
    `status: ${status}`,
    '--- stdout ---',
    redact(out.text()),
    '--- stderr ---',
    redact(err.text()),
    '',
  ].join('\n')
  writeFileAtomic(logFile, logText)

  const summary =
    status === 'concluida' ? answer.slice(0, 300) : `${status}: ${message ?? ''}`.slice(0, 300)
  try {
    reconcile(ctx, { final: true, resumo: summary })
  } catch (error) {
    process.stderr.write(`reconciliação final falhou: ${error.message}\n`)
  }
  try {
    publish(
      root,
      {
        sessao: session.id,
        trace: estado.trace,
        agente: estado.para,
        ferramenta: tool,
        origem: 'supervisor',
        tipo: 'despacho',
        despacho: { id: gid, concluido: true, de: estado.de, para: estado.para },
        resumo: `Delegação ${gid}: ${status}.`,
      },
      { sessao: session.id },
    )
  } catch (error) {
    process.stderr.write(`não consegui publicar o fim do despacho: ${error.message}\n`)
  }
  const last = readJson(path.join(dir, 'estado.json')) ?? estado
  writeDelegation(root, {
    ...last,
    status,
    codigo: code,
    fim: new Date().toISOString(),
    mensagem: message ?? undefined,
    log: logFile,
    cancelar: undefined,
  })
  return code
}
