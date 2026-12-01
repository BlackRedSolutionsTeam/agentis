import path from 'node:path'
import { writeJsonAtomic, writeFileAtomic, ensureDir } from './root.mjs'
import { fail } from './output.mjs'
import { randomId } from './hash.mjs'
import { spawnDetached } from './processes.mjs'
import { SLUG, loadSession, newSessionId, newTrace, createSession } from './session.mjs'
import { transact } from './state.mjs'
import { mapCheck } from './dispatch.mjs'
import { buildInvocation, pickTool, resolveBinary, EXECUTABLES } from './tools.mjs'
import { delegationDir, writeDelegation } from './delegate.mjs'
import { limitCheck, deadlineFor, recordStart } from './limits.mjs'
import { ensureIntegrity } from './integrity.mjs'
import { readTask } from './tasks.mjs'
import { writeRequest } from './inbox.mjs'

export function requesterOf(config, session) {
  if (session.agente) return session.agente
  if (config.raizes.length === 1) return config.raizes[0]
  return fail(2, 'A sessão não tem agente: use --de <slug>.')
}

function startContext(ctx, options) {
  const { config } = ctx
  if (ctx.fromEnv) {
    if (options.raiz || options.de)
      fail(2, 'Dentro de uma sessão do Agentis não se usa --raiz nem --de.')
    if (options.sessao && options.sessao !== ctx.sessionId)
      fail(2, '--sessao precisa ser a sessão do ambiente (AGENTIS_SESSION).')
  }
  if (options.sessao || (!(options.raiz || options.de) && ctx.fromEnv)) {
    const id = options.sessao ?? ctx.sessionId
    const session = loadSession(ctx.root, id)
    if (!session) fail(2, `Sessão desconhecida: ${id}`)
    if (session.status !== 'ativa') fail(2, `A sessão ${id} não está ativa.`)
    const requester = requesterOf(config, session)
    return {
      parent: session,
      requester,
      pilha: session.pilha.length > 0 ? session.pilha : [requester],
      trace: session.trace,
      root: false,
    }
  }
  if (options.raiz)
    return { parent: null, requester: null, pilha: [], trace: newTrace(), root: true }
  if (options.de) {
    if (!SLUG.test(options.de) || !config.agentes[options.de])
      fail(2, `--de ${options.de}: agente desconhecido.`)
    return {
      parent: null,
      requester: options.de,
      pilha: [options.de],
      trace: newTrace(),
      root: false,
      implicit: true,
    }
  }
  return fail(2, 'Informe --sessao, --de ou --raiz.')
}

export function childEnv(plan, ids, tool, deadline) {
  return {
    AGENTIS_SESSION: ids.sid,
    AGENTIS_PARENT_SESSION: plan.parentId ?? '',
    AGENTIS_TRACE: plan.trace,
    AGENTIS_AGENT: plan.para,
    AGENTIS_TOOL: tool,
    AGENTIS_DELEGATION: ids.gid,
    AGENTIS_DEPTH: String(plan.pilha.length),
    AGENTIS_STACK: plan.pilha.join(','),
    AGENTIS_DEADLINE: new Date(deadline).toISOString(),
  }
}

export function spawnSupervisor(root, gid) {
  ensureIntegrity(root)
  spawnDetached(process.execPath, [process.argv[1], '_supervisor', gid], {
    cwd: root,
    env: process.env,
  })
}

export function createDelegation(ctx, spec) {
  const { root, layout } = ctx
  const { ids, plan, tool, deadline, tarefa, requester, raiz, parentTool } = spec
  const parentId = plan.parentId
  const taskFile = path.join(delegationDir(root, ids.gid), 'tarefa.md')
  const refused = transact(root, { sessao: parentId ?? ids.sid }, (_state, tx) => {
    const late = limitCheck(ctx, plan)
    if (late) return late
    const now = new Date().toISOString()
    createSession(root, {
      id: ids.sid,
      trace: plan.trace,
      pai: parentId,
      agente: plan.para,
      ferramenta: tool,
      profundidade: plan.pilha.length,
      pilha: plan.pilha,
      pid: null,
      inicio: now,
      prazo: new Date(deadline).toISOString(),
      status: 'ativa',
      delegacao: ids.gid,
    })
    ensureDir(delegationDir(root, ids.gid))
    writeFileAtomic(taskFile, tarefa)
    writeDelegation(root, {
      id: ids.gid,
      de: requester ?? plan.para,
      para: plan.para,
      sessaoPai: parentId,
      sessaoFilha: ids.sid,
      trace: plan.trace,
      ferramenta: tool,
      status: 'rodando',
      codigo: null,
      inicio: now,
      fim: null,
      prazo: new Date(deadline).toISOString(),
      pidSupervisor: null,
      pidFilho: null,
      raiz: raiz === true,
    })
    writeJsonAtomic(layout.ritmo, recordStart(layout, now))
    tx.add({
      sessao: parentId ?? ids.sid,
      trace: plan.trace,
      agente: requester ?? plan.para,
      ferramenta: parentTool ?? 'cli',
      origem: 'cli',
      tipo: 'despacho',
      despacho: {
        id: ids.gid,
        de: requester ?? plan.para,
        para: plan.para,
        pilha: plan.pilha,
        salto: plan.pilha.length,
        edita: true,
      },
      resumo: `Sessão nova ${ids.sid} (${tool}) para ${plan.para}.`,
    })
    tx.add({
      sessao: ids.sid,
      trace: plan.trace,
      agente: plan.para,
      ferramenta: tool,
      origem: 'supervisor',
      tipo: 'comecou',
      resumo: `Sessão ${ids.sid} de ${plan.para} começou (${tool}).`,
    })
    return null
  })
  return refused.result
}

export function iniciar(ctx, para, options) {
  const { config, root } = ctx
  if (config.modo !== 'sessoes')
    fail(2, 'Este time usa despacho central: não há sessões novas. Use o despacho.')
  if (!SLUG.test(para)) fail(2, `Nome de agente inválido: ${para}`)
  const start = startContext(ctx, options)
  if (!config.agentes[para]) fail(3, `${para} não existe neste time.`)
  if (options.raiz) {
    if (!config.raizes.includes(para)) fail(2, `${para} não é raiz deste time.`)
  } else {
    const outside = mapCheck(config, start.requester, para)
    if (outside) fail(3, outside.mensagem)
  }
  const plan = {
    para,
    trace: start.trace,
    pilha: options.raiz ? [para] : [...start.pilha, para],
    parentId: start.parent?.id ?? null,
  }
  const early = limitCheck(ctx, plan)
  if (early) fail(early[0], early[1])
  const minutes = options.tempo ?? config.limites.tempoPorDelegacaoMin
  if (!(minutes > 0 && minutes <= 60)) fail(2, '--tempo precisa estar entre 0 e 60 minutos.')
  const deadline = deadlineFor(start.parent?.prazo, minutes)
  const tarefa = options.tarefa ?? readTask(root, options.arquivo, ctx.cwd)
  const tool = pickTool(config, para, options.ferramenta, ctx.env)
  if (!options.simular && !resolveBinary(EXECUTABLES[tool], ctx.env)) {
    fail(6, `A ferramenta ${EXECUTABLES[tool]} não está no PATH.`)
  }
  const ids = { gid: randomId('g-', 12), sid: newSessionId() }
  const invocation = buildInvocation(tool, {
    root,
    config,
    para,
    gid: ids.gid,
    taskFile: path.join(delegationDir(root, ids.gid), 'tarefa.md'),
    outputFile: path.join(delegationDir(root, ids.gid), 'resposta.txt'),
    git: true,
    dry: options.simular === true || ctx.env.CODEX_SANDBOX !== undefined,
  })
  const env = childEnv(plan, ids, tool, deadline)
  if (options.simular) {
    const argv = [invocation.name, ...invocation.args].join(' ')
    return { simulado: true, argv, env: { ...env, ...invocation.env }, tarefa: tarefa.length }
  }
  if (!options.raiz && ctx.env.CODEX_SANDBOX && start.parent?.delegacao) {
    writeRequest(root, start.parent.id, ids.gid, { para, tarefa })
    return { simulado: false, id: ids.gid, agente: para, ferramenta: tool, status: 'rodando' }
  }
  ensureIntegrity(root, ctx.env)
  if (start.implicit) {
    const implicit = {
      id: newSessionId(),
      trace: start.trace,
      pai: null,
      agente: start.requester,
      ferramenta: 'cli',
      profundidade: 1,
      pilha: [start.requester],
      pid: null,
      inicio: new Date().toISOString(),
      prazo: null,
      status: 'ativa',
      delegacao: null,
      autoridade: true,
      implicita: true,
    }
    createSession(root, implicit)
    plan.parentId = implicit.id
  }
  const refused = createDelegation(ctx, {
    ids,
    plan,
    tool,
    deadline,
    tarefa,
    requester: start.requester,
    raiz: options.raiz,
    parentTool: start.parent?.ferramenta,
  })
  if (refused) fail(refused[0], refused[1])
  spawnSupervisor(root, ids.gid)
  return { simulado: false, id: ids.gid, agente: para, ferramenta: tool, status: 'rodando' }
}
