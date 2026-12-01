import fs from 'node:fs'
import path from 'node:path'
import { AgentisError } from './output.mjs'

const DEVICE_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i
const OPEN_AREAS = ['.agentis/tarefas/']

export class PathError extends AgentisError {
  constructor(kind, message) {
    super(2, message)
    this.kind = kind
  }
}

export function caseInsensitive(env = process.env) {
  return (
    process.platform === 'darwin' ||
    process.platform === 'win32' ||
    env.AGENTIS_CASE_INSENSITIVE === '1'
  )
}

export function keyOf(caminho, env = process.env) {
  return caseInsensitive(env) ? caminho.toLowerCase() : caminho
}

function invalid(message) {
  return new PathError('invalid', `Caminho recusado: ${message}`)
}

function normalizeInput(input) {
  if (typeof input !== 'string' || input.length === 0) throw invalid('vazio')
  if (input.includes('\0')) throw invalid('contém NUL')
  if (input.length > 1024) throw invalid('mais de 1.024 caracteres')
  if (input.startsWith('\\\\')) throw invalid('caminho de rede ou de dispositivo')
  let text = input
  if (process.platform === 'win32') text = text.replace(/\\/g, '/')
  else if (text.includes('\\')) throw invalid('contém barra invertida')
  let rest = text
  if (/^[a-zA-Z]:/.test(text)) {
    if (process.platform !== 'win32' || !/^[a-zA-Z]:\//.test(text))
      throw invalid('unidade de disco')
    rest = text.slice(2)
  }
  if (rest.includes(':')) throw invalid('fluxo alternativo ou dois-pontos')
  for (const segment of rest.split('/')) {
    if (segment === '' || segment === '.' || segment === '..') continue
    if (/[. ]$/.test(segment)) throw invalid('nome termina em ponto ou espaço')
    if (DEVICE_NAMES.test(segment.split('.')[0].trim())) throw invalid('nome de dispositivo')
  }
  return text
}

function nearestExisting(absolute) {
  let current = absolute
  for (;;) {
    try {
      fs.lstatSync(current)
      return current
    } catch {
      const parent = path.dirname(current)
      if (parent === current) return current
      current = parent
    }
  }
}

function outside(rel) {
  return rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)
}

export function resolveProjectPath(root, input) {
  const text = normalizeInput(input)
  const absolute = path.resolve(root, text)
  const rel = path.relative(root, absolute)
  if (outside(rel)) {
    const kind = path.isAbsolute(text) ? 'outside' : 'escape'
    throw new PathError(kind, `Caminho fora do projeto: ${input}`)
  }
  if (rel === '') throw invalid('é a raiz do projeto')
  let real
  try {
    real = fs.realpathSync(nearestExisting(absolute))
  } catch {
    throw new PathError('escape', `Link simbólico quebrado ou ilegível: ${input}`)
  }
  const realRel = path.relative(fs.realpathSync(root), real)
  if (outside(realRel))
    throw new PathError('escape', `Caminho sai do projeto por link simbólico: ${input}`)
  const existing = nearestExisting(absolute)
  const realFull = path.join(real, path.relative(existing, absolute))
  const caminho = rel.split(path.sep).join('/')
  const caminhoReal = path.relative(fs.realpathSync(root), realFull).split(path.sep).join('/')
  return { caminho, caminhoReal, chave: keyOf(caminho), absoluto: absolute }
}

export function isProtected(caminho) {
  const lower = caminho.toLowerCase()
  if (lower !== '.agentis' && !lower.startsWith('.agentis/')) return false
  return !OPEN_AREAS.some((area) => lower.startsWith(area))
}

export function isProtectedPath(rp) {
  return isProtected(rp.caminho) || (rp.caminhoReal !== undefined && isProtected(rp.caminhoReal))
}

export function isAgentisArea(caminho) {
  return caminho === '.agentis' || caminho.startsWith('.agentis/')
}
