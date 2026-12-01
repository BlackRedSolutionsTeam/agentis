import path from 'node:path'
import { gitStatus, gitHead, isGitRepo } from './git.mjs'
import { hashFile } from './hash.mjs'
import { keyOf, isAgentisArea } from './paths.mjs'
import { readJson, writeJsonAtomic } from './root.mjs'
import { sessionDir, writeSnapshot, eventBase } from './session.mjs'
import { publish } from './state.mjs'

export function baselineFile(root, sessionId) {
  return path.join(sessionDir(root, sessionId), 'linha-de-base.json')
}

export function readBaseline(root, sessionId) {
  return readJson(baselineFile(root, sessionId))
}

export function collectDirty(root) {
  const entries = gitStatus(root)
  if (entries === null) return null
  const files = {}
  for (const entry of entries) {
    if (isAgentisArea(entry.caminho)) continue
    const chave = keyOf(entry.caminho)
    if (files[chave]) continue
    files[chave] = {
      caminho: entry.caminho,
      estado: entry.estado,
      hash: hashFile(path.join(root, entry.caminho)),
    }
  }
  return files
}

export function captureBaseline(ctx) {
  const git = isGitRepo(ctx.root)
  const files = git ? (collectDirty(ctx.root) ?? {}) : {}
  const record = {
    criadoEm: new Date().toISOString(),
    git,
    head: git ? gitHead(ctx.root) : null,
    arquivos: files,
  }
  writeJsonAtomic(baselineFile(ctx.root, ctx.sessionId), record)
  writeSnapshot(ctx.root, ctx.sessionId, { ts: record.criadoEm, arquivos: snapshotOf(files) })
  const list = Object.values(files)
  if (list.length > 0 || git) {
    publish(
      ctx.root,
      {
        ...eventBase(ctx),
        tipo: 'linha-de-base',
        arquivos: list.slice(0, 50).map((f) => ({ caminho: f.caminho, depois: f.hash })),
        resumo: git
          ? `Linha de base: ${list.length} arquivo(s) com alterações antes da sessão.`
          : 'Sem git: alterações pré-existentes não são detectadas.',
      },
      { sessao: ctx.sessionId },
    )
  }
  return record
}

export function snapshotOf(files) {
  const snapshot = {}
  for (const [chave, file] of Object.entries(files)) {
    snapshot[chave] = { caminho: file.caminho, hash: file.hash }
  }
  return snapshot
}

export function ensureBaseline(ctx) {
  if (!ctx.config.quadro) return null
  return readBaseline(ctx.root, ctx.sessionId) ?? captureBaseline(ctx)
}

export function isPreexisting(baseline, base, chave, hash) {
  const entry = baseline?.arquivos?.[chave]
  if (!entry || entry.hash !== hash) return false
  return !(base && base.origem !== 'leu')
}
