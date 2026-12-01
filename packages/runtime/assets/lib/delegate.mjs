import fs from 'node:fs'
import path from 'node:path'
import { readJson, writeJsonAtomic, layoutOf } from './root.mjs'
import { fail, write, writeJson } from './output.mjs'
import { killOrphanGroup, pidAlive, sleep } from './processes.mjs'
import { loadSession, listSessions, markAbandoned, refreshSession } from './session.mjs'
import { readState } from './state.mjs'
import { readAllEvents } from './events.mjs'
import { readBaseline } from './baseline.mjs'
import { isGitRepo } from './git.mjs'
import { safeList } from './limits.mjs'
import { pendingRequestExists, GID } from './inbox.mjs'

export function delegationDir(root, gid) {
  return path.join(layoutOf(root).delegacoes, gid)
}

function checkGid(gid) {
  if (!GID.test(String(gid))) fail(2, `Identificador de delegação inválido: ${gid}`)
}

function pendingState(gid) {
  return { id: gid, status: 'rodando', inicio: new Date().toISOString(), pendente: true }
}

export function readDelegation(root, gid) {
  checkGid(gid)
  const file = path.join(delegationDir(root, gid), 'estado.json')
  const estado = readJson(file)
  if (!estado) {
    if (pendingRequestExists(root, gid)) return pendingState(gid)
    return fail(2, `Delegação desconhecida: ${gid}`)
  }
  if (estado.status === 'rodando') {
    const orphan = estado.pidSupervisor
      ? !pidAlive(estado.pidSupervisor)
      : Date.now() - new Date(estado.inicio).getTime() > 20000
    if (orphan) {
      const again = readJson(file)
      if (again?.status === 'rodando') {
        const updated = {
          ...again,
          status: 'falhou',
          codigo: 1,
          fim: new Date().toISOString(),
          mensagem: 'O supervisor da delegação morreu antes de terminar.',
        }
        writeJsonAtomic(file, updated)
        if (again.pidFilho) killOrphanGroup(again.pidFilho)
        const child = again.sessaoFilha ? loadSession(root, again.sessaoFilha) : null
        if (child) markAbandoned(root, child)
        return updated
      }
      return again ?? estado
    }
  }
  return estado
}

export function writeDelegation(root, estado) {
  writeJsonAtomic(path.join(delegationDir(root, estado.id), 'estado.json'), estado)
}

export function cleanOldLogs(layout, olderThanMs = 7 * 24 * 3600 * 1000) {
  const cutoff = Date.now() - olderThanMs
  let removed = 0
  const drop = (target) => {
    fs.rmSync(target, { recursive: true, force: true })
    removed += 1
  }
  for (const name of safeList(layout.logs)) {
    const target = path.join(layout.logs, name)
    if (fs.statSync(target).mtimeMs < cutoff) drop(target)
  }
  for (const name of safeList(layout.delegacoes)) {
    const dir = path.join(layout.delegacoes, name)
    const estado = readJson(path.join(dir, 'estado.json'))
    const ended = estado && estado.status !== 'rodando' && estado.fim
    if (ended && new Date(estado.fim).getTime() < cutoff) drop(dir)
  }
  for (const base of [layout.sessoes, layout.sessoesConfiaveis]) {
    for (const name of safeList(base)) {
      const dir = path.join(base, name)
      const session = readJson(path.join(dir, 'sessao.json'))
      const ended = session && session.status !== 'ativa' && session.fim
      if (ended && new Date(session.fim).getTime() < cutoff) drop(dir)
    }
  }
  return removed
}

export function renderResult(root, config, estado) {
  const dir = delegationDir(root, estado.id)
  if (estado.status === 'rodando') {
    const seconds = Math.round((Date.now() - new Date(estado.inicio).getTime()) / 1000)
    return { code: 20, text: `ainda rodando há ${seconds} s; rode de novo`, estado }
  }
  if (estado.status === 'concluida') {
    let text
    try {
      text = fs.readFileSync(path.join(dir, 'resposta.txt'), 'utf8')
    } catch {
      text = ''
    }
    const max = config.limites.respostaMaxCaracteres
    if (text.length > max) text = `${text.slice(0, max)}\n[resposta cortada: veja ${estado.log}]`
    return { code: 0, text, estado }
  }
  const codes = { falhou: 1, 'tempo-esgotado': 5, cancelada: 8 }
  const label = { falhou: 'falhou', 'tempo-esgotado': 'tempo esgotado', cancelada: 'cancelada' }[
    estado.status
  ]
  return {
    code: codes[estado.status] ?? 1,
    text: `A delegação ${estado.id} ${label}: ${estado.mensagem ?? 'sem detalhe'}${estado.log ? `\nLog: ${estado.log}` : ''}`,
    estado,
  }
}

export async function esperar(ctx, gid, seconds) {
  const limit = Date.now() + seconds * 1000
  for (;;) {
    const estado = readDelegation(ctx.root, gid)
    if (estado.status !== 'rodando' || Date.now() >= limit)
      return renderResult(ctx.root, ctx.config, estado)
    await sleep(Math.min(500, Math.max(50, limit - Date.now())))
  }
}

export function resultado(ctx, gid) {
  return renderResult(ctx.root, ctx.config, readDelegation(ctx.root, gid))
}

function ancestors(root, sessionId) {
  const chain = new Set()
  let current = loadSession(root, sessionId)
  while (current && !chain.has(current.id)) {
    chain.add(current.id)
    current = current.pai ? loadSession(root, current.pai) : null
  }
  return chain
}

function descendantsOf(root, gid) {
  const all = safeList(layoutOf(root).delegacoes)
    .map((name) => readJson(path.join(layoutOf(root).delegacoes, name, 'estado.json')))
    .filter(Boolean)
  const found = new Set([gid])
  let grew = true
  while (grew) {
    grew = false
    for (const estado of all) {
      if (found.has(estado.id)) continue
      const parent = all.find((p) => p.sessaoFilha === estado.sessaoPai && found.has(p.id))
      if (parent) {
        found.add(estado.id)
        grew = true
      }
    }
  }
  return [...found]
}

export function cancelar(ctx, gid) {
  const estado = readDelegation(ctx.root, gid)
  const caller = ctx.fromEnv ? ctx.sessionId : null
  const human = process.stdin.isTTY === true && process.stdout.isTTY === true && !caller
  let allowed = human
  if (!allowed && caller) {
    allowed = estado.sessaoPai === caller || ancestors(ctx.root, caller).has(estado.sessaoFilha)
    if (!allowed && estado.sessaoPai) allowed = ancestors(ctx.root, estado.sessaoPai).has(caller)
  }
  if (!allowed && !caller) {
    const parent = estado.sessaoPai ? loadSession(ctx.root, estado.sessaoPai) : null
    allowed = !parent || parent.implicita === true
  }
  if (!allowed)
    fail(
      2,
      'Só quem iniciou a delegação, um ancestral dela ou uma pessoa no terminal pode cancelar.',
    )
  let count = 0
  for (const id of descendantsOf(ctx.root, gid)) {
    const current = readJson(path.join(delegationDir(ctx.root, id), 'estado.json'))
    if (current?.status === 'rodando') {
      writeDelegation(ctx.root, { ...current, cancelar: true })
      count += 1
    }
  }
  return { cancelando: count, id: gid }
}

export function printStart(result, json) {
  if (json) {
    writeJson(result)
    return
  }
  write(
    [
      `delegacao: ${result.id}`,
      `agente: ${result.agente} (${result.ferramenta})`,
      'status: rodando',
      `Próximo: node .agentis/bin/agentis.mjs delegar esperar ${result.id}`,
    ].join('\n'),
  )
}

export function collectStatus(base) {
  const state = readState(base.root)
  const layout = layoutOf(base.root)
  const sessions = listSessions(base.root).map((session) => refreshSession(base.root, session))
  const now = Date.now()
  const delegacoes = []
  for (const name of safeList(layout.delegacoes)) {
    try {
      delegacoes.push(readDelegation(base.root, name))
    } catch {
      continue
    }
  }
  const baseline = base.sessionId ? readBaseline(base.root, base.sessionId) : null
  return {
    sessoes: sessions,
    reservas: Object.values(state.reservas).filter((r) => new Date(r.expira).getTime() > now),
    despachosAbertos: Object.entries(state.despachos)
      .filter(([, d]) => d.aberto)
      .map(([id, d]) => ({ id, ...d })),
    delegacoes,
    linhaDeBase: baseline
      ? { arquivos: Object.keys(baseline.arquivos).length, git: baseline.git }
      : null,
    git: isGitRepo(base.root),
    dados_nao_confiaveis: readAllEvents(layout.events).events.slice(-20),
  }
}
