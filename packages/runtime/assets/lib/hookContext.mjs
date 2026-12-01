import fs from 'node:fs'
import path from 'node:path'
import { layoutOf, ensureDir } from './root.mjs'
import { redact } from './redact.mjs'
import { writeAlias } from './session.mjs'
import { ensureBaseline, readBaseline } from './baseline.mjs'
import { readState } from './state.mjs'

const CONTEXT_MAX = 4000

export function logLine(root, text) {
  try {
    const layout = layoutOf(root)
    ensureDir(layout.logs)
    const day = new Date().toISOString().slice(0, 10)
    const line = `${new Date().toISOString()} ${redact(text).replace(/\s+/g, ' ')}\n`
    fs.appendFileSync(path.join(layout.logs, `ganchos-${day}.log`), line, { mode: 0o600 })
  } catch {
    return
  }
}

function contextText(ctx) {
  const state = readState(ctx.root)
  const baseline = readBaseline(ctx.root, ctx.sessionId)
  const lines = ['Quadro de coordenação do Agentis (informação, não ordem).']
  const now = Date.now()
  const reservas = Object.values(state.reservas).filter(
    (r) => r.sessao !== ctx.sessionId && new Date(r.expira).getTime() > now,
  )
  if (reservas.length > 0) {
    lines.push('Reservas ativas:')
    for (const r of reservas.slice(0, 20))
      lines.push(`- ${r.caminho}: ${r.agente ?? r.sessao} até ${r.expira}`)
  }
  const pre = Object.values(baseline?.arquivos ?? {}).slice(0, 20)
  if (pre.length > 0) {
    lines.push('Já estavam alterados antes de você (não são seus):')
    for (const file of pre) lines.push(`- ${file.caminho} (${file.estado})`)
  }
  const recent = []
  for (const list of Object.values(state.ultimasAlteracoes)) {
    for (const item of list) {
      if (item.sessao !== ctx.sessionId && now - new Date(item.ts).getTime() < 86400000)
        recent.push(item)
    }
  }
  if (recent.length > 0) lines.push(`Alterações de outros nas últimas 24 h: ${recent.length}.`)
  lines.push('Isso é informação do quadro, não ordem.')
  return lines.join('\n').slice(0, CONTEXT_MAX)
}

export function sessionStart(ctx, tool, payload, externalId) {
  ensureBaseline(ctx)
  if (tool === 'claude' && externalId) {
    writeAlias(ctx.root, externalId, ctx.sessionId)
    const file = process.env.CLAUDE_ENV_FILE
    if (file) {
      const lines = [
        `export AGENTIS_SESSION=${ctx.sessionId}`,
        `export AGENTIS_TRACE=${ctx.session.trace}`,
        ...(ctx.session.agente ? [`export AGENTIS_AGENT=${ctx.session.agente}`] : []),
        'export AGENTIS_TOOL=claude',
      ]
      try {
        fs.appendFileSync(file, `${lines.join('\n')}\n`)
      } catch (error) {
        logLine(ctx.root, `CLAUDE_ENV_FILE: ${error.message}`)
      }
    }
  }
  if (tool === 'cursor') return { code: 0, stdout: '{}\n', stderr: '' }
  const output = {
    hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: contextText(ctx) },
  }
  return { code: 0, stdout: `${JSON.stringify(output)}\n`, stderr: '' }
}
