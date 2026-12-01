import crypto from 'node:crypto'
import fs from 'node:fs'

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567'
const MAX_HASHED_BYTES = 50 * 1024 * 1024

export function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex')
}

export function sha1Hex(text) {
  return crypto.createHash('sha1').update(text).digest('hex')
}

export function base32(buffer) {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of buffer) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out
}

export function randomId(prefix, length) {
  const bytes = crypto.randomBytes(length)
  let out = ''
  for (const byte of bytes) out += ALPHABET[byte % 32]
  return `${prefix}${out}`
}

export function folderNameOf(sessionId) {
  if (/^s-[a-z2-7]{16}$/.test(sessionId)) return sessionId
  const digest = crypto.createHash('sha256').update(sessionId).digest()
  return `s-${base32(digest.subarray(0, 10))}`
}

export function hashFile(absolute) {
  let stat
  try {
    stat = fs.lstatSync(absolute)
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return 'ausente'
    return 'nao-verificavel'
  }
  if (!stat.isFile() || stat.size > MAX_HASHED_BYTES) return 'nao-verificavel'
  let descriptor
  try {
    descriptor = fs.openSync(absolute, 'r')
    const hash = crypto.createHash('sha256')
    const chunk = Buffer.allocUnsafe(1024 * 1024)
    for (;;) {
      const read = fs.readSync(descriptor, chunk, 0, chunk.length, null)
      if (read === 0) break
      hash.update(chunk.subarray(0, read))
    }
    return `sha256:${hash.digest('hex')}`
  } catch {
    return 'nao-verificavel'
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor)
  }
}
