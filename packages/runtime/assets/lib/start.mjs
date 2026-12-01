import { spawn } from 'node:child_process'
import { fail, write, writeJson } from './output.mjs'
import {
  createSession,
  makeContext,
  newSessionId,
  newTrace,
  loadSession,
  saveSession,
} from './session.mjs'
import { ensureIntegrity } from './integrity.mjs'
import { reconcile } from './reconcile.mjs'
import { publish } from './state.mjs'
import { ensureBaseline } from './baseline.mjs'
import { checkSandbox, interactiveInvocation, resolveBinary, EXECUTABLES } from './tools.mjs'

export async function iniciar(base, raiz, options) {
  const { root, config, env } = base
  if (!config.raizes.includes(raiz))
    fail(2, `${raiz} não é raiz deste time. Raízes: ${config.raizes.join(', ') || 'nenhuma'}.`)
  const tool = options.ferramenta ?? (config.ferramentaPadrao === 'codex' ? 'codex' : 'claude')
  if (tool !== 'claude' && tool !== 'codex')
    fail(6, 'agentis iniciar só funciona com claude e codex.')
  checkSandbox(tool, config, env)
  const invocation = interactiveInvocation(tool, root, config, raiz)
  const sid = newSessionId()
  const trace = newTrace()
  const added = {
    AGENTIS_SESSION: sid,
    AGENTIS_TRACE: trace,
    AGENTIS_AGENT: raiz,
    AGENTIS_TOOL: tool,
  }
  if (options.simular) {
    const result = { ferramenta: tool, bin: invocation.name, args: invocation.args, env: added }
    if (options.json) writeJson(result)
    else
      write(
        [
          `${invocation.name} ${invocation.args.join(' ')}`,
          ...Object.entries(added).map(([k, v]) => `${k}=${v}`),
        ].join('\n'),
      )
    return 0
  }
  const binary = resolveBinary(EXECUTABLES[tool], env)
  if (!binary) fail(6, `A ferramenta ${EXECUTABLES[tool]} não está no PATH.`)
  ensureIntegrity(root, env)
  createSession(root, {
    id: sid,
    trace,
    pai: null,
    agente: raiz,
    ferramenta: tool,
    profundidade: 1,
    pilha: [raiz],
    pid: null,
    inicio: new Date().toISOString(),
    prazo: null,
    status: 'ativa',
    delegacao: null,
    autoridade: true,
  })
  const ctx = makeContext({ root, config, env, sessionId: sid, origem: 'cli', tool })
  ensureBaseline(ctx)
  publish(
    root,
    {
      sessao: sid,
      trace,
      agente: raiz,
      ferramenta: tool,
      origem: 'cli',
      tipo: 'comecou',
      resumo: `Sessão ${sid} de ${raiz} começou (${tool}).`,
    },
    { sessao: sid },
  )
  const child = spawn(binary.bin, [...binary.prefix, ...invocation.args], {
    cwd: root,
    env: { ...env, ...added },
    stdio: 'inherit',
    shell: false,
  })
  const record = loadSession(root, sid)
  if (record && child.pid) saveSession(root, { ...record, pid: child.pid })
  const forward = (signal) => () => child.kill(signal)
  const handlers = ['SIGTERM', 'SIGHUP'].map((name) => [name, forward(name)])
  for (const [name, handler] of handlers) process.on(name, handler)
  const code = await new Promise((resolve) => {
    child.on('error', () => resolve(6))
    child.on('close', (exitCode, signal) => resolve(exitCode ?? (signal ? 143 : 1)))
  })
  for (const [name, handler] of handlers) process.off(name, handler)
  try {
    const report = reconcile(ctx, { final: true, resumo: 'Sessão interativa encerrada.' })
    write(report.texto)
  } catch (error) {
    process.stderr.write(`reconciliação final falhou: ${error.message}\n`)
  }
  return code
}
