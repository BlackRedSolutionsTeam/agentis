import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { layoutOf, ensureDir } from './root.mjs'
import { fail } from './output.mjs'
import { pidAlive, sleepSync } from './processes.mjs'

const TTL_MS = 30000
const RENEW_MS = 10000
const TRANSIENT = ['EPERM', 'EBUSY', 'ENOTEMPTY', 'EACCES']
const LOST_DIR = ['ENOENT', 'EINVAL', 'ENOTDIR']

export function lockWaitMs(env = process.env, strict = true) {
  const raw = env.AGENTIS_LOCK_WAIT_MS
  if (raw === undefined || raw === '') return 5000
  const value = Number(raw)
  if (Number.isInteger(value) && value >= 100 && value <= 30000) return value
  if (strict) fail(2, 'AGENTIS_LOCK_WAIT_MS inválida: use um inteiro de 100 a 30000')
  return 5000
}

function readOwner(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'owner.json'), 'utf8'))
  } catch {
    return null
  }
}

function isStale(dir) {
  const owner = readOwner(dir)
  if (owner) {
    if (new Date(owner.expira).getTime() < Date.now()) return true
    return owner.host === os.hostname() && !pidAlive(owner.pid)
  }
  try {
    return Date.now() - fs.statSync(dir).mtimeMs > 5000
  } catch {
    return false
  }
}

function removeWithRetry(target) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      fs.rmSync(target, { recursive: true, force: true })
      return
    } catch (error) {
      if (!TRANSIENT.includes(error.code)) throw error
      sleepSync(25)
    }
  }
}

function breakStale(dir) {
  const guard = `${dir}.breaker`
  try {
    fs.mkdirSync(guard)
  } catch (error) {
    if (error.code === 'EEXIST') {
      try {
        if (Date.now() - fs.statSync(guard).mtimeMs > 10000) removeWithRetry(guard)
      } catch {
        return false
      }
      return false
    }
    return false
  }
  try {
    if (!isStale(dir)) return false
    const grave = `${dir.replace(/lock\.d$/, '')}lock.stale-${crypto.randomBytes(6).toString('hex')}`
    try {
      fs.renameSync(dir, grave)
    } catch {
      return false
    }
    removeWithRetry(grave)
    return true
  } finally {
    removeWithRetry(guard)
  }
}

function ownerRecord(nonce, sessao) {
  return {
    pid: process.pid,
    host: os.hostname(),
    sessao: sessao ?? null,
    nonce,
    criado: new Date().toISOString(),
    expira: new Date(Date.now() + TTL_MS).toISOString(),
  }
}

export function acquireLock(root, options = {}) {
  const layout = layoutOf(root)
  ensureDir(layout.bus)
  const waitMs = options.waitMs ?? lockWaitMs(process.env, false)
  const nonce = crypto.randomBytes(8).toString('hex')
  const started = Date.now()
  for (;;) {
    try {
      fs.mkdirSync(layout.lock)
      fs.writeFileSync(
        path.join(layout.lock, 'owner.json'),
        JSON.stringify(ownerRecord(nonce, options.sessao)),
      )
      break
    } catch (error) {
      if (
        error.code !== 'EEXIST' &&
        !TRANSIENT.includes(error.code) &&
        !LOST_DIR.includes(error.code)
      )
        throw error
      if (error.code === 'EEXIST' && isStale(layout.lock) && breakStale(layout.lock)) continue
      if (Date.now() - started >= waitMs) {
        const owner = readOwner(layout.lock)
        fail(
          7,
          `Quadro ocupado${owner ? ` por pid ${owner.pid}` : ''}: não consegui o lock em ${waitMs} ms.`,
        )
      }
      sleepSync(5 + Math.floor(Math.random() * 45))
    }
  }
  let renewedAt = Date.now()
  return {
    renew() {
      if (Date.now() - renewedAt < RENEW_MS) return
      renewedAt = Date.now()
      fs.writeFileSync(
        path.join(layout.lock, 'owner.json'),
        JSON.stringify(ownerRecord(nonce, options.sessao)),
      )
    },
    release() {
      const owner = readOwner(layout.lock)
      if (owner && owner.nonce !== nonce) return
      removeWithRetry(layout.lock)
    },
  }
}

export function withLock(root, options, fn) {
  const lock = acquireLock(root, options)
  try {
    return fn(lock)
  } finally {
    lock.release()
  }
}

export function lockInfo(root) {
  const layout = layoutOf(root)
  if (!fs.existsSync(layout.lock)) return null
  const owner = readOwner(layout.lock)
  return { owner, stale: isStale(layout.lock) }
}

export function clearStaleLock(root) {
  const layout = layoutOf(root)
  if (!fs.existsSync(layout.lock) || !isStale(layout.lock)) return false
  return breakStale(layout.lock)
}
