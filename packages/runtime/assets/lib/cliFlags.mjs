import fs from 'node:fs'
import { fail } from './output.mjs'

export const SPECS = {
  status: { bool: ['json'], value: [] },
  read: { bool: ['json'], value: ['desde', 'limite', 'tipos'] },
  post: { bool: ['json'], value: ['resumo', 'arquivos', 'para', 'ref', 'agente'] },
  claim: { bool: ['json', 'reconhecer'], value: ['minutos', 'esperar', 'agente'] },
  release: { bool: ['json'], value: ['agente'] },
  check: { bool: ['json', 'diff'], value: ['agente'] },
  baseline: { bool: ['json', 'refazer'], value: [] },
  reconcile: { bool: ['json', 'final'], value: ['resumo'] },
  'despacho abrir': { bool: ['json'], value: ['pai', 'continua', 'resumo', 'agente'] },
  'despacho concluir': { bool: ['json'], value: ['resumo'] },
  'despacho pedido': { bool: ['json'], value: ['despacho', 'arquivo'] },
  'delegar iniciar': {
    bool: ['json', 'raiz', 'simular'],
    value: ['arquivo', 'sessao', 'de', 'ferramenta', 'tempo'],
  },
  'delegar esperar': { bool: ['json'], value: ['segundos'] },
  'delegar resultado': { bool: ['json'], value: [] },
  'delegar cancelar': { bool: ['json'], value: [] },
  iniciar: { bool: ['json', 'simular'], value: ['ferramenta'] },
  instalar: { bool: ['json', 'simular'], value: ['ferramenta'] },
  desinstalar: { bool: ['json', 'simular'], value: ['ferramenta'] },
  doctor: { bool: ['json', 'reparar', 'limpar'], value: [] },
  confiar: { bool: ['json'], value: [] },
}

export function parseFlags(args, spec) {
  const flags = {}
  const positional = []
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index]
    if (token === '--') {
      positional.push(...args.slice(index + 1))
      break
    }
    if (!token.startsWith('--') || token === '-') {
      positional.push(token)
      continue
    }
    const equals = token.indexOf('=')
    const name = token.slice(2, equals === -1 ? undefined : equals)
    if (spec.bool.includes(name)) {
      flags[name] = true
    } else if (spec.value.includes(name)) {
      if (equals !== -1) flags[name] = token.slice(equals + 1)
      else if (index + 1 < args.length) {
        flags[name] = args[index + 1]
        index += 1
      } else fail(2, `A opção --${name} precisa de um valor.`)
    } else {
      fail(2, `Opção desconhecida: --${name}`)
    }
  }
  return { flags, positional }
}

export function intFlag(value, name, min, max, fallback) {
  if (value === undefined) return fallback
  const number = Number(value)
  if (!Number.isInteger(number) || number < min || number > max) {
    fail(2, `--${name} precisa ser um inteiro de ${min} a ${max}.`)
  }
  return number
}

export function readStdinText() {
  const chunks = []
  const buffer = Buffer.alloc(65536)
  for (;;) {
    let read
    try {
      read = fs.readSync(0, buffer, 0, buffer.length, null)
    } catch (error) {
      if (error.code === 'EOF') break
      if (error.code === 'EAGAIN') continue
      throw error
    }
    if (read === 0) break
    chunks.push(Buffer.from(buffer.subarray(0, read)))
  }
  return Buffer.concat(chunks).toString('utf8')
}

export function listOf(text) {
  return text === undefined
    ? []
    : text
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item !== '')
}
