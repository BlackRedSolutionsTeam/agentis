import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SESSION_A, createSandbox, type Sandbox } from './helpers/sandbox'

let box: Sandbox

beforeEach(() => {
  box = createSandbox()
})
afterEach(() => box.cleanup())

function ignored(file: string): boolean {
  return spawnSync('git', ['-C', box.dir, 'check-ignore', '-q', file]).status === 0
}

describe('.agentis/.gitignore e permissões', () => {
  it('ignora bus, run, logs, tarefas e backup; não ignora bin, lib, agentis.json e config', () => {
    for (const file of [
      'bus/events.jsonl',
      'run/x.json',
      'logs/x.log',
      'tarefas/x.md',
      'backup/x',
    ]) {
      expect(ignored(`.agentis/${file}`), file).toBe(true)
    }
    for (const file of [
      'bin/agentis.mjs',
      'lib/cli.mjs',
      'agentis.json',
      'config/claude/settings.json',
      'manifesto.json',
    ]) {
      expect(ignored(`.agentis/${file}`), file).toBe(false)
    }
  })

  it('o runtime gera o que é ignorado sem sujar o git', () => {
    box.run(['post', 'comecou', '--resumo', 'x'], { env: box.as(SESSION_A) })
    expect(box.git('status', '--porcelain')).toBe('')
  })

  it.skipIf(process.platform === 'win32')('pastas em 0700 e arquivos em 0600', () => {
    box.run(['claim', 'src/a.ts'], { env: box.as(SESSION_A) })
    const mode = (relative: string) => fs.statSync(box.path(relative)).mode & 0o777
    for (const dir of [
      'bus',
      'run',
      'run/sessoes',
      `run/sessoes/${SESSION_A}`,
      'logs',
      'tarefas',
    ]) {
      expect(mode(`.agentis/${dir}`), dir).toBe(0o700)
    }
    for (const file of [
      'bus/events.jsonl',
      'bus/estado.json',
      `run/sessoes/${SESSION_A}/sessao.json`,
    ]) {
      expect(mode(`.agentis/${file}`), file).toBe(0o600)
    }
  })
})
