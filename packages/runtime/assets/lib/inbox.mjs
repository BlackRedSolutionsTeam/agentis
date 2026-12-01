import fs from 'node:fs'
import path from 'node:path'
import { layoutOf, writeJsonAtomic } from './root.mjs'
import { SESSION_ID } from './session.mjs'
import { folderNameOf } from './hash.mjs'

export const GID = /^g-[a-z2-7]{12}$/
export const MAX_REQUEST_BYTES = 262144

export function inboxDir(root, sessionId) {
  return path.join(layoutOf(root).pedidos, folderNameOf(sessionId))
}

export function writeRequest(root, sessionId, gid, body) {
  writeJsonAtomic(path.join(inboxDir(root, sessionId), `${gid}.json`), {
    para: body.para,
    tarefa: body.tarefa,
  })
}

export function pendingRequestExists(root, gid) {
  const base = layoutOf(root).pedidos
  let names
  try {
    names = fs.readdirSync(base)
  } catch {
    return false
  }
  return names.some((name) => {
    try {
      const stat = fs.statSync(path.join(base, name, `${gid}.json`))
      return Date.now() - stat.mtimeMs < 120000
    } catch {
      return false
    }
  })
}

export function takeRequests(root, sessionId) {
  if (!SESSION_ID.test(sessionId)) return []
  const dir = inboxDir(root, sessionId)
  let names
  try {
    names = fs.readdirSync(dir)
  } catch {
    return []
  }
  const taken = []
  for (const name of names) {
    const match = /^(g-[a-z2-7]{12})\.json$/.exec(name)
    if (!match) continue
    const file = path.join(dir, name)
    try {
      const stat = fs.lstatSync(file)
      if (!stat.isFile()) continue
      const raw = stat.size > MAX_REQUEST_BYTES ? null : fs.readFileSync(file, 'utf8')
      fs.renameSync(file, `${file}.atendido`)
      taken.push({ gid: match[1], raw })
    } catch {
      continue
    }
  }
  return taken
}
