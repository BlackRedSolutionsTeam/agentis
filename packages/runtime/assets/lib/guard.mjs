import { hashFile } from './hash.mjs'
import { gitStatus, gitDiffStat } from './git.mjs'
import { resolveProjectPath, isProtectedPath, PathError } from './paths.mjs'
import { fail } from './output.mjs'
import { quoteUntrusted } from './redact.mjs'
import { readBase, writeBase, loadSession, sessionAlive, eventBase } from './session.mjs'
import { readBaseline, ensureBaseline, isPreexisting } from './baseline.mjs'
import { transact } from './state.mjs'

export function clock(iso) {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

export function resolveAll(root, inputs) {
  return inputs.map((input) => {
    try {
      return resolveProjectPath(root, input)
    } catch (error) {
      if (error instanceof PathError) fail(2, error.message)
      throw error
    }
  })
}

export function reservationHolder(root, state, chave, me, agent = null, now = Date.now()) {
  const reserva = state.reservas[chave]
  if (!reserva) return null
  if (reserva.sessao === me) {
    const other = agent && reserva.agente && reserva.agente !== agent
    if (!other || new Date(reserva.expira).getTime() <= now) return null
    const base = loadSession(root, me)?.agente ?? null
    return reserva.agente === base ? null : reserva
  }
  if (new Date(reserva.expira).getTime() <= now) return null
  const owner = loadSession(root, reserva.sessao)
  if (owner && !sessionAlive(owner)) return null
  return reserva
}

function authorOf(state, chave, me, afterSeq) {
  const list = state.ultimasAlteracoes[chave] ?? []
  const other = [...list].reverse().find((item) => item.sessao !== me && item.seq > afterSeq)
  return other ? `${other.agente ?? 'outro agente'} (${other.sessao})` : null
}

function dirtyNow(ctx, caminho) {
  const entries = gitStatus(ctx.root, [caminho])
  return entries !== null && entries.some((entry) => entry.caminho === caminho)
}

export function evaluate(ctx, rp, view) {
  const base = { caminho: rp.caminho }
  if (isProtectedPath(rp)) {
    return {
      ...base,
      estado: 'protegido',
      codigo: 2,
      mensagem: 'Área do Agentis: edite só por comandos do runtime.',
    }
  }
  const hash = hashFile(rp.absoluto)
  const state = view.state
  const me = ctx.sessionId
  const own = readBase(ctx.root, me, rp.chave)
  const recent = (state.ultimasAlteracoes[rp.chave] ?? []).slice(-3)
  const result = (estado, codigo, mensagem) => ({
    ...base,
    estado,
    codigo,
    mensagem,
    hash,
    ultimasAlteracoes: recent,
  })
  if (hash === 'nao-verificavel') {
    return result('nao-verificavel', 0, 'Arquivo especial ou grande demais: não consigo verificar.')
  }
  const holder = reservationHolder(ctx.root, state, rp.chave, me, ctx.hookAgent)
  if (holder) {
    const resumo = state.resumos[holder.sessao]
    const nota = resumo ? ` Resumo dele: ${quoteUntrusted(resumo)}.` : ''
    return result(
      'reservado',
      10,
      `Reservado por ${holder.agente ?? 'outro agente'} (${holder.sessao}) desde ${clock(holder.desde)} até ${clock(holder.expira)}.${nota} Trabalhe em outra parte, mande \`post pergunta --para ${holder.agente ?? '<agente>'}\` ou espere.`,
    )
  }
  if (isPreexisting(view.baseline, own, rp.chave, hash)) {
    const entry = view.baseline.arquivos[rp.chave]
    const author = authorOf(state, rp.chave, me, 0)
    return result(
      'pre-existente',
      12,
      `Este arquivo já tinha alterações antes de você começar (${entry.estado})${author ? `, de ${author}` : ''}, e elas não são suas. Veja \`git diff -- ${rp.caminho}\`. Se a tarefa exige editar, rode \`node .agentis/bin/agentis.mjs claim ${rp.caminho} --reconhecer\`; as mudanças que já estavam lá continuam não sendo suas.`,
    )
  }
  if (own && own.hash !== hash) {
    const author =
      authorOf(state, rp.chave, me, own.seq ?? 0) ?? 'fora do Agentis (editor, formatador ou git)'
    const stat = gitDiffStat(ctx.root, rp.caminho)
    return result(
      'alterado',
      11,
      `${rp.caminho} mudou desde a sua leitura: ${author}.${stat ? ` ${stat}` : ''} Releia o arquivo e refaça a edição.`,
    )
  }
  if (!own && hash !== 'ausente' && view.baseline?.git !== false) {
    const entry = view.baseline?.arquivos?.[rp.chave]
    const ownAlterou = (state.ultimasAlteracoes[rp.chave] ?? []).some((item) => item.sessao === me)
    const outsideBaseline = !entry || entry.hash !== hash
    if (outsideBaseline && !ownAlterou && dirtyNow(ctx, rp.caminho)) {
      return result(
        'alterado',
        11,
        `${rp.caminho} mudou durante a sua sessão: fora do Agentis (editor, formatador ou git). Releia o arquivo e refaça a edição.`,
      )
    }
  }
  const mine = state.reservas[rp.chave]?.sessao === me
  return result(mine || own ? 'seu' : 'livre', 0, mine || own ? 'Arquivo seu.' : 'Arquivo livre.')
}

export function viewOf(ctx) {
  ensureBaseline(ctx)
  return { state: ctx.state, baseline: readBaseline(ctx.root, ctx.sessionId) }
}

export function checkFiles(ctx, inputs) {
  const resolved = resolveAll(ctx.root, inputs)
  const view = viewOf(ctx)
  return resolved.map((rp) => ({ rp, verdict: evaluate(ctx, rp, view) }))
}

export function autoReserve(ctx, verdicts, minutes) {
  const expira = new Date(Date.now() + minutes * 60000).toISOString()
  let conflict = null
  const { events } = transact(ctx.root, { sessao: ctx.sessionId }, (state, tx) => {
    for (const { rp } of verdicts) {
      const holder = reservationHolder(ctx.root, state, rp.chave, ctx.sessionId, ctx.hookAgent)
      if (holder) {
        conflict = { rp, holder, state }
        return
      }
    }
    tx.add({
      ...eventBase(ctx),
      tipo: 'reservou',
      arquivos: verdicts.map(({ rp, verdict }) => ({ caminho: rp.caminho, depois: verdict.hash })),
      expira,
    })
  })
  if (conflict) return { conflict }
  const seq = events.length > 0 ? events[events.length - 1].seq : 0
  for (const { rp, verdict } of verdicts) {
    const existing = readBase(ctx.root, ctx.sessionId, rp.chave)
    if (existing && existing.hash === verdict.hash && existing.origem !== 'leu') continue
    writeBase(ctx.root, ctx.sessionId, rp.chave, {
      caminho: rp.caminho,
      hash: verdict.hash,
      origem: 'reservou',
      seq,
    })
  }
  return { conflict: null }
}
