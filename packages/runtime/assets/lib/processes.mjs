import { spawn, spawnSync } from 'node:child_process'

const sleeper = new Int32Array(new SharedArrayBuffer(4))

export function sleepSync(ms) {
  Atomics.wait(sleeper, 0, 0, ms)
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code === 'EPERM'
  }
}

function groupAlive(pid) {
  try {
    process.kill(-pid, 0)
    return true
  } catch (error) {
    return error.code === 'EPERM'
  }
}

export function terminateWindows(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return
  spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
    shell: false,
    windowsHide: true,
    stdio: 'ignore',
  })
}

export async function killTree(pid, graceMs = 10000) {
  if (!Number.isInteger(pid) || pid <= 0) return
  if (process.platform === 'win32') {
    terminateWindows(pid)
    return
  }
  try {
    process.kill(-pid, 'SIGTERM')
  } catch {
    try {
      process.kill(pid, 'SIGTERM')
    } catch {
      return
    }
  }
  const limit = Date.now() + graceMs
  while (Date.now() < limit && (groupAlive(pid) || pidAlive(pid))) await sleep(100)
  try {
    process.kill(-pid, 'SIGKILL')
  } catch {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      return
    }
  }
}

export function spawnDetached(bin, args, options) {
  const child = spawn(bin, args, {
    ...options,
    shell: false,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  })
  child.unref()
  return child
}

export function ancestorPids(limit = 12) {
  const found = new Set()
  if (process.platform === 'win32') return found
  let current = process.ppid
  for (let depth = 0; depth < limit && Number.isInteger(current) && current > 1; depth += 1) {
    if (found.has(current)) break
    found.add(current)
    const result = spawnSync('ps', ['-o', 'ppid=', '-p', String(current)], { encoding: 'utf8' })
    current = Number.parseInt(String(result.stdout ?? '').trim(), 10)
  }
  return found
}

export function groupLeaderOf(pid) {
  if (process.platform === 'win32' || !Number.isInteger(pid) || pid <= 0) return null
  const result = spawnSync('ps', ['-o', 'pgid=', '-p', String(pid)], { encoding: 'utf8' })
  const value = Number.parseInt(String(result.stdout ?? '').trim(), 10)
  return Number.isInteger(value) ? value : null
}

export function killOrphanGroup(pid) {
  if (!pidAlive(pid) || groupLeaderOf(pid) !== pid) return false
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    try {
      process.kill(-pid, signal)
    } catch {
      return true
    }
    if (signal === 'SIGTERM') sleepSync(300)
    if (!pidAlive(pid)) return true
  }
  return true
}
