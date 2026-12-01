import fs from 'node:fs'
import path from 'node:path'
import { AgentisError } from './output.mjs'
import { SLUG, loadSession } from './session.mjs'
import { mapCheck } from './dispatch.mjs'
import { layoutOf } from './root.mjs'
import { pickTool, resolveBinary, EXECUTABLES } from './tools.mjs'
import { delegationDir, writeDelegation } from './delegate.mjs'
import { deadlineFor } from './limits.mjs'
import { ensureIntegrity } from './integrity.mjs'
import { createDelegation, requesterOf, spawnSupervisor } from './launch.mjs'
import { takeRequests, GID } from './inbox.mjs'
import { MAX_TASK_BYTES, decodeTask } from './tasks.mjs'
import { newSessionId } from './session.mjs'

function parseBody(raw) {
  if (raw === null) throw new AgentisError(2, 'O pedido passa do tamanho permitido.')
  let body
  try {
    body = JSON.parse(raw)
  } catch {
    throw new AgentisError(2, 'O pedido não é JSON válido.')
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body))
    throw new AgentisError(2, 'O pedido precisa ser um objeto.')
  const { para, tarefa } = body
  if (typeof para !== 'string' || !SLUG.test(para))
    throw new AgentisError(2, 'O pedido tem um agente inválido.')
  if (typeof tarefa !== 'string' || tarefa.length === 0)
    throw new AgentisError(2, 'O pedido não tem tarefa.')
  if (Buffer.byteLength(tarefa) > MAX_TASK_BYTES)
    throw new AgentisError(2, 'A tarefa é grande demais.')
  decodeTask(Buffer.from(tarefa, 'utf8'))
  return { para, tarefa }
}

function refuse(root, gid, parent, requester, code, message) {
  const now = new Date().toISOString()
  writeDelegation(root, {
    id: gid,
    de: requester ?? 'desconhecido',
    para: 'desconhecido',
    sessaoPai: parent.id,
    sessaoFilha: null,
    trace: parent.trace,
    ferramenta: null,
    status: 'falhou',
    codigo: code,
    inicio: now,
    fim: now,
    prazo: null,
    pidSupervisor: null,
    pidFilho: null,
    recusada: true,
    mensagem: message,
  })
}

function handle(base, parent, gid, raw) {
  const { root, config } = base
  if (!GID.test(gid)) return
  if (fs.existsSync(path.join(delegationDir(root, gid), 'estado.json'))) return
  let requester = null
  try {
    requester = requesterOf(config, parent)
    const { para, tarefa } = parseBody(raw)
    ensureIntegrity(root, {})
    if (config.modo !== 'sessoes') throw new AgentisError(2, 'Este time não usa sessões novas.')
    if (!config.agentes[para]) throw new AgentisError(3, `${para} não existe neste time.`)
    const outside = mapCheck(config, requester, para)
    if (outside) throw new AgentisError(3, outside.mensagem)
    const pilha = parent.pilha.length > 0 ? parent.pilha : [requester]
    const plan = { para, trace: parent.trace, pilha: [...pilha, para], parentId: parent.id }
    const tool = pickTool(config, para, undefined, {})
    if (!resolveBinary(EXECUTABLES[tool], process.env))
      throw new AgentisError(6, `A ferramenta ${EXECUTABLES[tool]} não está no PATH.`)
    const deadline = deadlineFor(parent.prazo, config.limites.tempoPorDelegacaoMin)
    const ids = { gid, sid: newSessionId() }
    const refused = createDelegation(base, {
      ids,
      plan,
      tool,
      deadline,
      tarefa,
      requester,
      raiz: false,
      parentTool: parent.ferramenta,
    })
    if (refused) throw new AgentisError(refused[0], refused[1])
    spawnSupervisor(root, gid)
  } catch (error) {
    if (!(error instanceof AgentisError)) throw error
    refuse(root, gid, parent, requester, error.code, error.message)
  }
}

export function relayRequests(root, config, parent) {
  const base = { root, config, layout: layoutOf(root), env: {}, cwd: root }
  const current = loadSession(root, parent.id)
  if (!current || current.status !== 'ativa') return 0
  let handled = 0
  for (const { gid, raw } of takeRequests(root, parent.id)) {
    handle(base, parent, gid, raw)
    handled += 1
  }
  return handled
}
