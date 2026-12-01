import { layoutOf, ensureLayout, readJson, writeJsonAtomic } from './root.mjs'
import { buildEvent, readAllEvents, tailSeq, appendLines } from './events.mjs'
import { keyOf } from './paths.mjs'
import { withLock, lockWaitMs } from './lock.mjs'

export function emptyState() {
  return {
    v: 1,
    ultimoSeq: 0,
    reservas: {},
    despachos: {},
    arvores: {},
    ultimasAlteracoes: {},
    resumos: {},
  }
}

function tree(state, trace) {
  if (!trace) return { despachos: 0, sessoes: 0 }
  state.arvores[trace] ??= { despachos: 0, sessoes: 0 }
  return state.arvores[trace]
}

function applyDispatch(state, event) {
  const info = event.despacho
  if (info.concluido) {
    const open = state.despachos[info.id]
    if (open) open.aberto = false
    return
  }
  state.despachos[info.id] = {
    trace: event.trace ?? null,
    sessao: event.sessao ?? null,
    de: info.de ?? null,
    para: info.para ?? null,
    pai: info.pai ?? null,
    pilha: info.pilha ?? [],
    salto: info.salto ?? 0,
    edita: info.edita === true,
    aberto: true,
    ts: event.ts,
  }
  const counters = tree(state, event.trace)
  if (String(info.id).startsWith('g-')) counters.sessoes += 1
  else counters.despachos += 1
}

export function applyEvent(state, event) {
  state.ultimoSeq = event.seq
  if (
    event.resumo &&
    ['comecou', 'alterou', 'pergunta', 'resposta', 'terminou'].includes(event.tipo)
  ) {
    state.resumos[event.sessao] = event.resumo
  }
  if (event.tipo === 'reservou') {
    for (const arquivo of event.arquivos ?? []) {
      state.reservas[keyOf(arquivo.caminho)] = {
        caminho: arquivo.caminho,
        sessao: event.sessao,
        agente: event.agente,
        desde: event.ts,
        expira: event.expira,
        seq: event.seq,
      }
    }
  } else if (event.tipo === 'liberou') {
    for (const arquivo of event.arquivos ?? []) {
      const key = keyOf(arquivo.caminho)
      if (state.reservas[key]?.sessao === event.sessao) delete state.reservas[key]
    }
  } else if (event.tipo === 'alterou') {
    for (const arquivo of event.arquivos ?? []) {
      const key = keyOf(arquivo.caminho)
      const list = state.ultimasAlteracoes[key] ?? []
      list.push({
        seq: event.seq,
        sessao: event.sessao,
        agente: event.agente,
        depois: arquivo.depois,
        ts: event.ts,
      })
      state.ultimasAlteracoes[key] = list.slice(-5)
    }
  } else if (event.tipo === 'despacho' && event.despacho?.id) {
    applyDispatch(state, event)
  }
}

export function rebuildState(root, lock) {
  const layout = layoutOf(root)
  const state = emptyState()
  const { events } = readAllEvents(layout.events)
  for (const event of events) {
    applyEvent(state, event)
    lock?.renew()
  }
  return state
}

function stateIsFresh(stored, seq) {
  return stored && stored.v === 1 && stored.ultimoSeq === seq && stored.reservas && stored.despachos
}

export function readState(root) {
  const layout = layoutOf(root)
  const seq = tailSeq(layout.events)
  const stored = readJson(layout.estado)
  if (stateIsFresh(stored, seq)) return { ...emptyState(), ...stored }
  return rebuildState(root)
}

export function transact(root, options, fn) {
  const layout = layoutOf(root)
  ensureLayout(layout)
  return withLock(
    root,
    { sessao: options.sessao, waitMs: options.waitMs ?? lockWaitMs(process.env, false) },
    (lock) => {
      const seq = tailSeq(layout.events)
      const stored = readJson(layout.estado)
      const state = stateIsFresh(stored, seq)
        ? { ...emptyState(), ...stored }
        : rebuildState(root, lock)
      const queue = []
      const tx = {
        add(input) {
          queue.push(input)
        },
      }
      const result = fn(state, tx)
      const events = []
      for (const input of queue) {
        const event = buildEvent(input, state.ultimoSeq + 1)
        applyEvent(state, event)
        events.push(event)
      }
      if (events.length > 0) {
        appendLines(layout.events, events)
        writeJsonAtomic(layout.estado, state)
      } else if (!stateIsFresh(stored, seq)) {
        writeJsonAtomic(layout.estado, state)
      }
      return { result, events }
    },
  )
}

export function publish(root, inputs, options = {}) {
  const list = Array.isArray(inputs) ? inputs : [inputs]
  const outcome = transact(root, options, (_state, tx) => {
    for (const input of list) tx.add(input)
  })
  return outcome.events
}
