import fs from 'node:fs'
import { sanitizeSummary } from './redact.mjs'
import { fail } from './output.mjs'

export const EVENT_TYPES = [
  'comecou',
  'linha-de-base',
  'reservou',
  'liberou',
  'alterou',
  'reconheceu',
  'despacho',
  'aviso',
  'pergunta',
  'resposta',
  'terminou',
]

export const POSTABLE_TYPES = ['comecou', 'terminou', 'aviso', 'pergunta', 'resposta']

const MAX_LINE_BYTES = 16 * 1024
const MAX_FILES = 50
const TAIL_BYTES = 64 * 1024

function requireFields(event) {
  const need = {
    comecou: ['resumo'],
    'linha-de-base': ['arquivos'],
    reservou: ['arquivos', 'expira'],
    liberou: ['arquivos'],
    alterou: ['arquivos'],
    reconheceu: ['arquivos'],
    despacho: ['despacho'],
    aviso: ['motivo', 'resumo'],
    pergunta: ['para', 'resumo'],
    resposta: ['ref', 'resumo'],
    terminou: ['resumo'],
  }[event.tipo]
  if (!need) fail(2, `Tipo de evento desconhecido: ${event.tipo}`)
  for (const field of need) {
    const value = event[field]
    if (value === undefined || value === null || value === '') {
      fail(2, `O evento ${event.tipo} exige ${field}.`)
    }
  }
}

export function buildEvent(input, seq) {
  requireFields(input)
  const event = { v: 1, seq, ts: new Date().toISOString() }
  for (const key of ['sessao', 'trace', 'agente', 'ferramenta', 'origem', 'tipo']) {
    if (input[key] !== undefined && input[key] !== null) event[key] = input[key]
  }
  if (Array.isArray(input.arquivos) && input.arquivos.length > 0) {
    event.arquivos = input.arquivos.slice(0, MAX_FILES)
  }
  if (input.resumo !== undefined && input.resumo !== '')
    event.resumo = sanitizeSummary(input.resumo)
  for (const key of ['para', 'ref', 'expira', 'motivo', 'despacho']) {
    if (input[key] !== undefined && input[key] !== null && input[key] !== '')
      event[key] = input[key]
  }
  return fitLine(event)
}

function fitLine(event) {
  let size = Buffer.byteLength(JSON.stringify(event))
  while (size > MAX_LINE_BYTES && event.arquivos && event.arquivos.length > 1) {
    event.arquivos = event.arquivos.slice(0, Math.ceil(event.arquivos.length / 2))
    size = Buffer.byteLength(JSON.stringify(event))
  }
  if (size > MAX_LINE_BYTES && event.resumo) {
    event.resumo = event.resumo.slice(0, 500)
  }
  return event
}

export function parseLine(line) {
  if (line.trim() === '') return null
  try {
    const value = JSON.parse(line)
    if (value && typeof value === 'object' && value.v === 1 && Number.isInteger(value.seq)) {
      return value
    }
  } catch {
    return null
  }
  return null
}

export function readAllEvents(file) {
  let text
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch {
    return { events: [], invalid: 0 }
  }
  const lines = text.split('\n')
  const complete = lines.slice(0, -1)
  const events = []
  let invalid = 0
  for (const line of complete) {
    if (line.trim() === '') continue
    const event = parseLine(line)
    if (event) events.push(event)
    else invalid += 1
  }
  return { events, invalid }
}

export function tailSeq(file) {
  let descriptor
  try {
    descriptor = fs.openSync(file, 'r')
  } catch {
    return 0
  }
  try {
    const size = fs.fstatSync(descriptor).size
    if (size === 0) return 0
    const length = Math.min(size, TAIL_BYTES)
    const buffer = Buffer.alloc(length)
    fs.readSync(descriptor, buffer, 0, length, size - length)
    const lines = buffer.toString('utf8').split('\n')
    lines.pop()
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      if (index === 0 && size > length) break
      const event = parseLine(lines[index])
      if (event) return event.seq
    }
  } finally {
    fs.closeSync(descriptor)
  }
  const all = readAllEvents(file).events
  return all.length > 0 ? all[all.length - 1].seq : 0
}

export function appendLines(file, events) {
  let prefix = ''
  try {
    const size = fs.statSync(file).size
    if (size > 0) {
      const descriptor = fs.openSync(file, 'r')
      const last = Buffer.alloc(1)
      fs.readSync(descriptor, last, 0, 1, size - 1)
      fs.closeSync(descriptor)
      if (last[0] !== 10) prefix = '\n'
    }
  } catch {
    prefix = ''
  }
  const body = events.map((event) => `${JSON.stringify(event)}\n`).join('')
  fs.appendFileSync(file, prefix + body, { mode: 0o600 })
}
