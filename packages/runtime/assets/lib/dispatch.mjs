import { fail } from './output.mjs'
import { randomId } from './hash.mjs'
import { SLUG, eventBase, newTrace, openDispatches } from './session.mjs'
import { transact } from './state.mjs'

const MAX_REQUESTS = 4
const MAX_TASK = 20000
const STALE_MS = 60 * 60 * 1000
const FENCE_NAME = 'agentis-delegar'

function stripAccents(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '')
}

function normalizeKeys(item) {
  const out = {}
  for (const [key, value] of Object.entries(item)) out[stripAccents(key).toLowerCase()] = value
  return out
}

function findBlocks(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let open = null
  for (const line of lines) {
    if (!open) {
      const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
      if (!match) continue
      if (match[1][0] === '`' && match[2].includes('`')) continue
      open = {
        char: match[1][0],
        length: match[1].length,
        info: match[2].replace(/\s+/g, '').toLowerCase(),
        lines: [],
      }
      continue
    }
    const closing = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line)
    if (closing && closing[1][0] === open.char && closing[1].length >= open.length) {
      if (open.info === FENCE_NAME) blocks.push(open.lines.join('\n'))
      open = null
      continue
    }
    open.lines.push(line)
  }
  if (open && open.info === FENCE_NAME) blocks.push(open.lines.join('\n'))
  return blocks
}

function jsonPosition(content, error) {
  const match = /position (\d+)/.exec(error.message)
  const position = match ? Math.min(Number(match[1]), content.length) : 0
  const before = content.slice(0, position).split('\n')
  return { linha: before.length, coluna: before[before.length - 1].length + 1 }
}

function checkItem(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      erro: 'campo-faltando',
      mensagem: 'Cada pedido deve ser um objeto com "para" e "tarefa".',
    }
  }
  const item = normalizeKeys(raw)
  for (const field of ['para', 'tarefa']) {
    if (typeof item[field] !== 'string' || item[field].trim() === '') {
      return { ok: false, erro: 'campo-faltando', mensagem: `Falta o campo "${field}" no pedido.` }
    }
  }
  if (!SLUG.test(item.para)) {
    return {
      ok: false,
      erro: 'slug-invalido',
      mensagem: `"${item.para.slice(0, 80)}" não é um nome de agente válido.`,
    }
  }
  if (item.tarefa.length > MAX_TASK) {
    return {
      ok: false,
      erro: 'tarefa-grande',
      mensagem: `A tarefa passa de ${MAX_TASK} caracteres.`,
    }
  }
  const retomar = typeof item.retomar === 'string' && item.retomar !== '' ? item.retomar : undefined
  return { ok: true, para: item.para, tarefa: item.tarefa, retomar }
}

export function parseDelegationRequests(text) {
  const blocks = findBlocks(String(text ?? '').replace(/^\uFEFF/, ''))
  if (blocks.length === 0) return { pedidos: [], semPedido: true }
  const pedidos = []
  for (const block of blocks) {
    const content = block.replace(/^\uFEFF/, '').trim()
    if (content === '') {
      pedidos.push({
        ok: false,
        erro: 'sem-json',
        mensagem: 'O bloco agentis-delegar está vazio: coloque um JSON.',
      })
      continue
    }
    let value
    try {
      value = JSON.parse(content)
    } catch (error) {
      const { linha, coluna } = jsonPosition(content, error)
      pedidos.push({
        ok: false,
        erro: 'json-invalido',
        mensagem: `JSON inválido na linha ${linha}, coluna ${coluna}.`,
        linha,
        coluna,
      })
      continue
    }
    for (const raw of Array.isArray(value) ? value : [value]) pedidos.push(checkItem(raw))
  }
  if (pedidos.length > MAX_REQUESTS) {
    pedidos.length = MAX_REQUESTS
    pedidos.push({
      ok: false,
      erro: 'muitos-pedidos',
      mensagem: `No máximo ${MAX_REQUESTS} pedidos por resposta.`,
    })
  }
  return { pedidos, semPedido: false }
}

function stackCheck(config, pilha) {
  if (pilha.length > config.limites.profundidade) {
    return {
      motivo: 'profundidade',
      mensagem: `A cadeia ${pilha.join(' → ')} passa da profundidade máxima (${config.limites.profundidade}).`,
    }
  }
  const para = pilha[pilha.length - 1]
  if (pilha.filter((slug) => slug === para).length > config.limites.repeticoesNaPilha) {
    return {
      motivo: 'repeticao',
      mensagem: `${para} já aparece ${config.limites.repeticoesNaPilha} vezes na cadeia ${pilha.join(' → ')}.`,
    }
  }
  return null
}

export function mapCheck(config, requester, para) {
  if (!config.agentes[para]) {
    return { motivo: 'fora-do-mapa', mensagem: `${para} não existe neste time.` }
  }
  if (!config.agentes[requester]?.delega.includes(para)) {
    return {
      motivo: 'fora-do-mapa',
      mensagem: `${requester} não pode acionar ${para}: fora do mapa.`,
    }
  }
  return null
}

export function validateRequests(config, dispatch, parsed) {
  const requester = dispatch.para
  const pedidos = parsed.pedidos.map((pedido) => {
    if (!pedido.ok) return pedido
    if (pedido.para === requester) {
      return {
        ok: false,
        erro: 'destino-igual',
        mensagem: `${requester} não pode delegar a si mesmo.`,
      }
    }
    const outside = mapCheck(config, requester, pedido.para)
    if (outside) return { ok: false, erro: outside.motivo, mensagem: outside.mensagem }
    const pilha = [...dispatch.pilha, pedido.para]
    const limit = stackCheck(config, pilha)
    if (limit) return { ok: false, erro: limit.motivo, mensagem: limit.mensagem }
    return { ...pedido, pilha }
  })
  return { ...parsed, pedidos }
}

function pickRoot(ctx, flag) {
  if (flag) {
    if (!ctx.config.raizes.includes(flag)) fail(2, `${flag} não é raiz deste time.`)
    return flag
  }
  if (ctx.session.agente) return ctx.session.agente
  if (ctx.config.raizes.length === 1) return ctx.config.raizes[0]
  return fail(2, 'Há mais de uma raiz: informe --agente <raiz>.')
}

export function openDispatch(ctx, para, options = {}) {
  if (!SLUG.test(para)) fail(2, `Nome de agente inválido: ${para}`)
  if (options.pai && options.continua) fail(2, 'Use --pai ou --continua, não os dois.')
  const config = ctx.config
  const root = pickRoot(ctx, options.raiz)
  const id = randomId('d-', 12)
  const { result } = transact(ctx.root, { sessao: ctx.sessionId }, (state, tx) => {
    const now = Date.now()
    const mine = openDispatches(state, ctx.sessionId)
    const stale = mine.filter((d) => now - new Date(d.ts).getTime() > STALE_MS)
    for (const old of stale) {
      tx.add({
        ...eventBase(ctx),
        trace: old.trace,
        tipo: 'despacho',
        despacho: { id: old.id, concluido: true, de: old.de, para: old.para },
        resumo: 'Despacho concluído sozinho: aberto há mais de 60 minutos.',
      })
      tx.add({
        ...eventBase(ctx),
        tipo: 'aviso',
        motivo: 'delegacao-recusada',
        resumo: `Despacho ${old.id} (${old.para}) ficou aberto por mais de 60 minutos e foi concluído.`,
      })
    }
    const live = mine.filter((d) => !stale.includes(d))
    const parent = options.pai ? state.despachos[options.pai] : null
    const continued = options.continua ? state.despachos[options.continua] : null
    for (const [name, found] of [
      ['--pai', parent],
      ['--continua', continued],
    ]) {
      const ref = name === '--pai' ? options.pai : options.continua
      if (ref && (!found || found.sessao !== ctx.sessionId))
        fail(2, `${name} ${ref}: despacho desconhecido nesta sessão.`)
    }
    if (continued && continued.para !== para) {
      fail(2, `--continua ${options.continua} é de ${continued.para}, não de ${para}.`)
    }
    const requester = parent ? parent.para : continued ? continued.para : root
    const refuse = (motivo, mensagem) => {
      tx.add({ ...eventBase(ctx), tipo: 'aviso', motivo: 'delegacao-recusada', resumo: mensagem })
      return { permitido: false, motivo, mensagem }
    }
    if (!continued) {
      const outside = mapCheck(config, requester, para)
      if (outside) return refuse(outside.motivo, outside.mensagem)
    } else if (!config.agentes[para]) {
      return refuse('fora-do-mapa', `${para} não existe neste time.`)
    }
    const pilha = continued ? continued.pilha : [...(parent ? parent.pilha : [root]), para]
    const limit = stackCheck(config, pilha)
    if (limit) return refuse(limit.motivo, limit.mensagem)
    const trace = parent?.trace ?? continued?.trace ?? newTrace()
    const used = state.arvores[trace]?.despachos ?? 0
    if (used + 1 > config.limites.despachosPorArvore) {
      return refuse(
        'despachos',
        `A árvore já tem ${used} despachos; o limite é ${config.limites.despachosPorArvore}.`,
      )
    }
    const edita = config.agentes[para].edita
    if (edita) {
      const skip = new Set([options.pai, options.continua].filter(Boolean))
      const busy = live.find((d) => d.edita && !skip.has(d.id))
      if (busy) {
        const message = `O despacho ${busy.id} (${busy.para}) edita arquivos nesta sessão; conclua-o antes (edicao-em-paralelo).`
        return refuse('edicao-em-paralelo', message)
      }
    }
    const info = {
      id,
      pai: parent ? options.pai : (continued?.pai ?? undefined),
      de: requester,
      para,
      pilha,
      salto: pilha.length,
      edita,
    }
    tx.add({ ...eventBase(ctx), trace, tipo: 'despacho', despacho: info, resumo: options.resumo })
    return {
      permitido: true,
      id,
      pilha,
      salto: pilha.length,
      limite: {
        profundidade: config.limites.profundidade,
        despachos: config.limites.despachosPorArvore,
      },
    }
  })
  return result
}

export function concludeDispatch(ctx, id, resumo) {
  const { result } = transact(ctx.root, { sessao: ctx.sessionId }, (state, tx) => {
    const found = state.despachos[id]
    if (!found) fail(2, `Despacho desconhecido: ${id}`)
    if (found.sessao !== ctx.sessionId) fail(2, `O despacho ${id} é de outra sessão.`)
    tx.add({
      ...eventBase(ctx),
      trace: found.trace,
      tipo: 'despacho',
      despacho: { id, concluido: true, de: found.de, para: found.para },
      resumo: resumo || `Despacho ${id} concluído.`,
    })
    return { ok: true }
  })
  return result
}

export function refusalCode(motivo) {
  return motivo === 'fora-do-mapa' ? 3 : 4
}
