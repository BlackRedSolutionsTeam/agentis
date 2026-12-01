import fs from 'node:fs'
import path from 'node:path'
import { layoutOf, readJson, writeJsonAtomic } from './root.mjs'
import { fail } from './output.mjs'
import { sha256Hex } from './hash.mjs'

function listFiles(dir, prefix, into) {
  let names
  try {
    names = fs.readdirSync(dir)
  } catch {
    return
  }
  for (const name of names.sort()) {
    const full = path.join(dir, name)
    const stat = fs.lstatSync(full)
    if (stat.isDirectory()) listFiles(full, `${prefix}${name}/`, into)
    else into[`${prefix}${name}`] = `sha256:${sha256Hex(fs.readFileSync(full))}`
  }
}

export function runtimeHashes(root) {
  const layout = layoutOf(root)
  const hashes = {}
  listFiles(layout.bin, 'bin/', hashes)
  listFiles(layout.lib, 'lib/', hashes)
  try {
    hashes['agentis.json'] = `sha256:${sha256Hex(fs.readFileSync(layout.agentisJson))}`
  } catch {
    hashes['agentis.json'] = 'ausente'
  }
  return hashes
}

export function recordTrust(root) {
  const layout = layoutOf(root)
  writeJsonAtomic(layout.confianca, {
    criado: new Date().toISOString(),
    arquivos: runtimeHashes(root),
  })
}

export function integrityProblems(root) {
  const trust = readJson(layoutOf(root).confianca)
  if (!trust?.arquivos) return null
  const current = runtimeHashes(root)
  const names = new Set([...Object.keys(trust.arquivos), ...Object.keys(current)])
  return [...names].filter((name) => trust.arquivos[name] !== current[name])
}

export function ensureIntegrity(root, env = process.env) {
  const problems = integrityProblems(root)
  if (problems === null) {
    if (env.AGENTIS_SESSION || env.CODEX_SANDBOX) {
      fail(
        9,
        'O runtime ainda não foi aprovado por uma pessoa: rode node .agentis/bin/agentis.mjs confiar fora de uma sessão de agente.',
      )
    }
    recordTrust(root)
    return
  }
  if (problems.length > 0) {
    fail(
      9,
      `O runtime mudou desde a última aprovação (${problems.slice(0, 5).join(', ')}). Revise com git diff e, se foi você, rode node .agentis/bin/agentis.mjs confiar.`,
    )
  }
}

export function trustCommand(root, env = process.env) {
  if (env.AGENTIS_SESSION || env.CODEX_SANDBOX) {
    fail(9, 'Só uma pessoa, fora de uma sessão de agente, pode aprovar o runtime.')
  }
  recordTrust(root)
  return Object.keys(runtimeHashes(root)).length
}
