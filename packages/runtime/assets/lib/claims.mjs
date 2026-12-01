import { hashFile } from './hash.mjs'
import { quoteUntrusted } from './redact.mjs'
import { sleepSync } from './processes.mjs'
import { resolveAll, reservationHolder } from './guard.mjs'
import { isProtectedPath } from './paths.mjs'
import { fail } from './output.mjs'
import {
  SLUG,
  eventBase,
  loadSession,
  readBase,
  readCursor,
  sessionAlive,
  writeBase,
  writeCursor,
} from './session.mjs'
import { ensureBaseline, isPreexisting } from './baseline.mjs'
import { publish, transact } from './state.mjs'
import { EVENT_TYPES, POSTABLE_TYPES, readAllEvents } from './events.mjs'

function untrusted(text) {
  return text ? quoteUntrusted(text) : null
}

function attempt(ctx, files, options, baseline) {
  const expira = new Date(Date.now() + options.minutos * 60000).toISOString()
  const me = ctx.sessionId
  const { result, events } = transact(ctx.root, { sessao: me }, (state, tx) => {
    const conflicts = []
    const preexisting = []
    const takeovers = []
    const acknowledged = []
    for (const file of files) {
      const reserva = state.reservas[file.chave]
      const holder = reservationHolder(ctx.root, state, file.chave, me, ctx.hookAgent)
      if (holder) {
        conflicts.push({
          caminho: file.caminho,
          agente: holder.agente,
          sessao: holder.sessao,
          desde: holder.desde,
          expira: holder.expira,
          ultimoResumo: untrusted(state.resumos[holder.sessao]),
        })
        continue
      }
      if (reserva && reserva.sessao !== me) takeovers.push(reserva)
      const base = readBase(ctx.root, me, file.chave)
      if (isPreexisting(baseline, base, file.chave, file.hash)) {
        if (options.reconhecer) acknowledged.push(file)
        else
          preexisting.push({ caminho: file.caminho, estado: baseline.arquivos[file.chave].estado })
      }
    }
    if (conflicts.length > 0) return { codigo: 10, conflitos: conflicts, preexistentes: [] }
    if (preexisting.length > 0) return { codigo: 12, conflitos: [], preexistentes: preexisting }
    for (const reserva of takeovers) {
      const owner = loadSession(ctx.root, reserva.sessao)
      tx.add({
        ...eventBase(ctx),
        tipo: 'aviso',
        motivo: 'reserva-assumida',
        resumo: `Assumi a reserva de ${reserva.caminho}, que era de ${reserva.agente ?? 'outra sessão'} (${reserva.sessao}, ${owner && !sessionAlive(owner) ? 'sessão encerrada ou abandonada' : 'prazo vencido'}).`,
      })
    }
    tx.add({
      ...eventBase(ctx),
      tipo: 'reservou',
      arquivos: files.map((f) => ({ caminho: f.caminho, depois: f.hash })),
      expira,
    })
    if (acknowledged.length > 0) {
      tx.add({
        ...eventBase(ctx),
        tipo: 'reconheceu',
        arquivos: acknowledged.map((f) => ({ caminho: f.caminho, depois: f.hash })),
        resumo: 'Reconheci alterações pré-existentes; elas continuam não sendo minhas.',
      })
    }
    return {
      codigo: 0,
      conflitos: [],
      preexistentes: [],
      reconhecidos: acknowledged.map((f) => f.chave),
      expira,
    }
  })
  return { result, events }
}

export function claim(ctx, inputs, options) {
  const resolved = resolveAll(ctx.root, inputs)
  for (const file of resolved) {
    if (isProtectedPath(file))
      fail(2, `Área do Agentis: ${file.caminho} só se edita por comandos do runtime.`)
  }
  const baseline = ensureBaseline(ctx)
  const deadline = Date.now() + options.esperar * 1000
  for (;;) {
    const files = resolved.map((file) => ({ ...file, hash: hashFile(file.absoluto) }))
    const { result, events } = attempt(ctx, files, options, baseline)
    if (result.codigo === 0) {
      const seq = events.length > 0 ? events[events.length - 1].seq : 0
      for (const file of files) {
        const origem = result.reconhecidos.includes(file.chave) ? 'reconheceu' : 'reservou'
        writeBase(ctx.root, ctx.sessionId, file.chave, {
          caminho: file.caminho,
          hash: file.hash,
          origem,
          seq,
        })
      }
      return {
        codigo: 0,
        concedido: true,
        reservas: files.map((file) => ({ caminho: file.caminho, expira: result.expira })),
        conflitos: [],
        preexistentes: [],
      }
    }
    if (result.codigo === 12 || Date.now() >= deadline) {
      return {
        codigo: result.codigo,
        concedido: false,
        reservas: [],
        conflitos: result.conflitos,
        preexistentes: result.preexistentes,
      }
    }
    sleepSync(500)
  }
}

export function release(ctx, inputs) {
  const wanted = inputs.length > 0 ? resolveAll(ctx.root, inputs).map((f) => f.chave) : null
  const { result } = transact(ctx.root, { sessao: ctx.sessionId }, (state, tx) => {
    const mine = Object.entries(state.reservas).filter(
      ([chave, reserva]) => reserva.sessao === ctx.sessionId && (!wanted || wanted.includes(chave)),
    )
    const names = mine.map(([, reserva]) => reserva.caminho)
    for (let index = 0; index < names.length; index += 50) {
      tx.add({
        ...eventBase(ctx),
        tipo: 'liberou',
        arquivos: names.slice(index, index + 50).map((caminho) => ({ caminho })),
      })
    }
    return names
  })
  return result
}

export function postEvent(ctx, input) {
  const { tipo } = input
  if (!POSTABLE_TYPES.includes(tipo)) {
    if (EVENT_TYPES.includes(tipo))
      fail(2, `O tipo ${tipo} é reservado ao runtime: use o comando próprio.`)
    fail(2, `Tipo de evento inválido: ${tipo}. Use ${POSTABLE_TYPES.join(', ')}.`)
  }
  const event = { ...eventBase(ctx), tipo }
  if (input.resumo !== undefined) event.resumo = input.resumo
  if (input.para !== undefined) {
    if (input.para !== '*' && !SLUG.test(input.para)) fail(2, `--para inválido: ${input.para}`)
    event.para = input.para
  }
  if (input.ref !== undefined) event.ref = input.ref
  if (tipo === 'aviso') event.motivo = 'agente'
  if (['comecou', 'terminou', 'aviso', 'pergunta', 'resposta'].includes(tipo) && !input.resumo) {
    fail(2, `O evento ${tipo} exige resumo.`)
  }
  if (tipo === 'pergunta' && !input.para) fail(2, 'O evento pergunta exige para.')
  if (tipo === 'resposta' && input.ref === undefined) fail(2, 'O evento resposta exige ref.')
  if (input.arquivos && input.arquivos.length > 0) {
    event.arquivos = resolveAll(ctx.root, input.arquivos).map((rp) => ({ caminho: rp.caminho }))
  }
  const [published] = publish(ctx.root, event, { sessao: ctx.sessionId })
  return published
}

export function readBoard(ctx, options) {
  const since = options.desde ?? readCursor(ctx.root, ctx.sessionId)
  const types = options.tipos ?? []
  for (const type of types)
    if (!EVENT_TYPES.includes(type)) fail(2, `Tipo de evento desconhecido: ${type}`)
  const all = readAllEvents(ctx.layout.events).events
  const picked = all
    .filter((e) => e.seq > since && (types.length === 0 || types.includes(e.tipo)))
    .slice(0, options.limite ?? 50)
  const cursor = picked.length > 0 ? picked[picked.length - 1].seq : since
  writeCursor(ctx.root, ctx.sessionId, Math.max(cursor, readCursor(ctx.root, ctx.sessionId)))
  return { dados_nao_confiaveis: picked, cursor }
}
