import { collectDirty, readBaseline } from './baseline.mjs'
import {
  eventBase,
  listSessions,
  loadSession,
  readBase,
  readReported,
  saveSession,
  sessionAlive,
  writeBase,
  writeReported,
} from './session.mjs'
import { transact } from './state.mjs'

function otherActiveSessions(ctx) {
  const mine = ctx.session.inicio
  return listSessions(ctx.root).filter(
    (session) =>
      session.id !== ctx.sessionId &&
      (sessionAlive(session) || (session.fim && session.fim >= mine)),
  )
}

function lastBy(list, predicate) {
  return [...list].reverse().find(predicate)
}

function describe(names) {
  return names.length > 0 ? names.join(', ') : 'nenhum'
}

export function reconcile(ctx, options = {}) {
  const baseline = readBaseline(ctx.root, ctx.sessionId)
  const dirty = options.dirty ?? collectDirty(ctx.root) ?? {}
  const others = otherActiveSessions(ctx)
  const reported = readReported(ctx.root, ctx.sessionId)
  const report = { seus: [], naoSeus: [], semAutor: [] }
  const bases = []

  const { events } = transact(ctx.root, { sessao: ctx.sessionId }, (state, tx) => {
    const announced = []
    const unsigned = []
    for (const [chave, file] of Object.entries(dirty)) {
      const alterations = state.ultimasAlteracoes[chave] ?? []
      const mine = lastBy(alterations, (item) => item.sessao === ctx.sessionId)
      const baselineEntry = baseline?.arquivos?.[chave]
      if (baselineEntry && baselineEntry.hash === file.hash && mine?.depois !== file.hash) {
        report.naoSeus.push(file.caminho)
        continue
      }
      if (mine && mine.depois === file.hash) {
        report.seus.push(file.caminho)
        continue
      }
      const other = lastBy(
        alterations,
        (item) => item.sessao !== ctx.sessionId && item.depois === file.hash,
      )
      if (other) {
        report.naoSeus.push(file.caminho)
        continue
      }
      if (others.length === 0) {
        const base = readBase(ctx.root, ctx.sessionId, chave)
        announced.push({
          caminho: file.caminho,
          antes: base?.hash ?? baselineEntry?.hash ?? 'nao-verificavel',
          depois: file.hash,
        })
        bases.push({ chave, file })
        report.seus.push(file.caminho)
      } else {
        report.semAutor.push(file.caminho)
        if (reported[chave] !== file.hash) unsigned.push({ chave, file })
      }
    }
    if (announced.length > 0) {
      tx.add({ ...eventBase(ctx), origem: 'reconciliacao', tipo: 'alterou', arquivos: announced })
      tx.add({
        ...eventBase(ctx),
        tipo: 'aviso',
        motivo: 'edicao-nao-anunciada',
        resumo: `Edição não anunciada, atribuída a esta sessão: ${announced.map((a) => a.caminho).join(', ')}`,
      })
    }
    if (unsigned.length > 0) {
      tx.add({
        ...eventBase(ctx),
        tipo: 'aviso',
        motivo: 'mudanca-sem-autor',
        resumo: `Mudança sem autor (há outras sessões ativas): ${unsigned.map((u) => u.file.caminho).join(', ')}`,
      })
      for (const { chave, file } of unsigned) reported[chave] = file.hash
    }
    if (options.final) {
      const held = Object.values(state.reservas).filter((r) => r.sessao === ctx.sessionId)
      for (let index = 0; index < held.length; index += 50) {
        tx.add({
          ...eventBase(ctx),
          tipo: 'liberou',
          arquivos: held.slice(index, index + 50).map((r) => ({ caminho: r.caminho })),
        })
      }
      tx.add({
        ...eventBase(ctx),
        tipo: 'terminou',
        resumo: options.resumo || 'Sessão encerrada.',
      })
    }
  })

  const seq = events.length > 0 ? events[events.length - 1].seq : 0
  for (const { chave, file } of bases) {
    writeBase(ctx.root, ctx.sessionId, chave, {
      caminho: file.caminho,
      hash: file.hash,
      origem: 'alterou',
      seq,
    })
  }
  writeReported(ctx.root, ctx.sessionId, reported)
  if (options.final) {
    const current = loadSession(ctx.root, ctx.sessionId) ?? ctx.session
    saveSession(ctx.root, { ...current, status: 'encerrada', fim: new Date().toISOString() })
  }
  report.texto = [
    `Arquivos que você alterou: ${describe(report.seus)}`,
    `Não são seus: ${describe(report.naoSeus)}`,
    `Sem autor: ${describe(report.semAutor)}`,
    report.seus.length > 0
      ? `No commit, use \`git add -- ${report.seus.join(' ')}\``
      : 'Nada seu para commitar.',
  ].join('\n')
  return report
}
