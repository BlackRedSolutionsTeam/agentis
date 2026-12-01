import fs from 'node:fs'
import path from 'node:path'
import { layoutOf, ensureDir } from './root.mjs'
import { fail } from './output.mjs'

export const MAX_TASK_BYTES = 204800

function readStdin(limit) {
  const chunks = []
  let total = 0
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
    total += read
    if (total > limit) fail(2, `A tarefa passa de ${limit} bytes.`)
    chunks.push(Buffer.from(buffer.subarray(0, read)))
  }
  return Buffer.concat(chunks)
}

export function decodeTask(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return fail(2, 'A tarefa não é UTF-8 válido.')
  }
}

export function readTask(root, arquivo, cwd) {
  let buffer
  if (arquivo === undefined || arquivo === '-') {
    if (arquivo === undefined && process.stdin.isTTY)
      fail(2, 'Informe --arquivo <f> ou envie a tarefa pelo stdin.')
    buffer = readStdin(MAX_TASK_BYTES)
  } else {
    const tarefas = layoutOf(root).tarefas
    ensureDir(tarefas)
    const absolute = path.resolve(cwd, arquivo)
    let real
    try {
      real = fs.realpathSync(absolute)
      if (fs.lstatSync(absolute).isSymbolicLink()) fail(2, 'A tarefa não pode ser link simbólico.')
    } catch (error) {
      if (error.code !== undefined && typeof error.code === 'string')
        fail(2, `Não consegui ler a tarefa ${arquivo}.`)
      throw error
    }
    const realTarefas = fs.realpathSync(tarefas)
    if (!real.startsWith(realTarefas + path.sep))
      fail(2, 'A tarefa precisa estar em .agentis/tarefas/.')
    const stat = fs.statSync(real)
    if (!stat.isFile()) fail(2, 'A tarefa precisa ser um arquivo comum.')
    if (stat.size > MAX_TASK_BYTES) fail(2, `A tarefa passa de ${MAX_TASK_BYTES} bytes.`)
    buffer = fs.readFileSync(real)
  }
  if (buffer.length === 0) fail(2, 'A tarefa está vazia.')
  return decodeTask(buffer)
}
