import fs from 'node:fs'
import path from 'node:path'
import { readJson } from './root.mjs'
import { fail } from './output.mjs'
import { listSessions, sessionAlive } from './session.mjs'

const MIN_REMAINING_MS = 30000
const PARENT_MARGIN_MS = 15000
const PER_MINUTE = 10

export function safeList(dir) {
  try {
    return fs.readdirSync(dir)
  } catch {
    return []
  }
}

function liveDelegations(layout, root) {
  return listSessions(root).filter((session) => {
    if (!session.delegacao || !sessionAlive(session)) return false
    const estado = readJson(path.join(layout.delegacoes, session.delegacao, 'estado.json'))
    return estado?.status === 'rodando'
  })
}

function recentStarts(layout) {
  const list = readJson(layout.ritmo, [])
  const since = Date.now() - 60000
  return (Array.isArray(list) ? list : []).filter((ts) => new Date(ts).getTime() > since)
}

export function recordStart(layout, now) {
  return [...recentStarts(layout), now]
}

function sessionsOfTrace(layout, trace) {
  let count = 0
  for (const name of safeList(layout.delegacoes)) {
    const estado = readJson(path.join(layout.delegacoes, name, 'estado.json'))
    if (estado?.trace === trace && estado.recusada !== true) count += 1
  }
  return count
}

export function limitCheck(ctx, plan) {
  const { config, layout } = ctx
  if (plan.pilha.length > config.limites.profundidade) {
    return [
      4,
      `A cadeia ${plan.pilha.join(' → ')} passa da profundidade máxima (${config.limites.profundidade}).`,
    ]
  }
  const repeated = plan.pilha.filter((slug) => slug === plan.para).length
  if (repeated > config.limites.repeticoesNaPilha) {
    return [
      4,
      `${plan.para} já aparece ${config.limites.repeticoesNaPilha} vezes na cadeia ${plan.pilha.join(' → ')}.`,
    ]
  }
  const used = sessionsOfTrace(layout, plan.trace)
  if (used + 1 > config.limites.despachosPorArvore) {
    return [
      4,
      `A árvore já abriu ${used} sessões; o limite é ${config.limites.despachosPorArvore}.`,
    ]
  }
  if (liveDelegations(layout, ctx.root).length >= config.limites.sessoesVivas) {
    return [4, `Já há ${config.limites.sessoesVivas} sessões vivas no projeto.`]
  }
  if (recentStarts(layout).length >= PER_MINUTE) {
    return [4, `Já foram iniciadas ${PER_MINUTE} delegações no último minuto; espere um pouco.`]
  }
  return null
}

export function deadlineFor(parentPrazo, minutes) {
  const own = Date.now() + minutes * 60000
  const parentLimit = parentPrazo ? new Date(parentPrazo).getTime() - PARENT_MARGIN_MS : Infinity
  const deadline = Math.min(own, parentLimit)
  if (deadline - Date.now() < MIN_REMAINING_MS) {
    fail(5, 'Prazo insuficiente: restam menos de 30 s para a sessão filha.')
  }
  return deadline
}
