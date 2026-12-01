import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  SESSION_A,
  createSandbox,
  defaultConfig,
  type RunResult,
  type Sandbox,
} from './helpers/sandbox'

const posix = describe.skipIf(process.platform === 'win32')

let box: Sandbox
let env: Record<string, string>

function sessionsBox(config: Parameters<typeof createSandbox>[0] = {}): void {
  box = createSandbox({ modo: 'sessoes', ...config })
  env = box.installFakeCli()
}

beforeEach(() => sessionsBox())
afterEach(async () => {
  const dir = box.trusted('delegacoes')
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir)) box.run(['delegar', 'cancelar', name], { env })
    await new Promise((resolve) => setTimeout(resolve, 600))
  }
  box.cleanup()
}, 60_000)

function task(name: string, text: string): string {
  box.write(`.agentis/tarefas/${name}.md`, text)
  return `.agentis/tarefas/${name}.md`
}

function start(
  slug: string,
  text: string,
  extra: string[] = [],
  extraEnv: Record<string, string | undefined> = {},
): RunResult & { id: string } {
  const file = task(`t-${Math.random().toString(36).slice(2)}`, text)
  const result = box.run(['delegar', 'iniciar', slug, '--raiz', '--arquivo', file, ...extra], {
    env: { ...env, ...extraEnv },
  })
  return { ...result, id: /delegacao: (g-[a-z2-7]+)/.exec(result.stdout)?.[1] ?? '' }
}

async function finish(id: string, seconds = 60): Promise<RunResult> {
  const limit = Date.now() + seconds * 1000
  for (;;) {
    const result = await box.runAsync(['delegar', 'esperar', id, '--segundos', '5'], { env })
    if (result.code !== 20 || Date.now() > limit) return result
  }
}

function estado(id: string): Record<string, unknown> {
  return JSON.parse(
    fs.readFileSync(box.trusted('delegacoes', id, 'estado.json'), 'utf8'),
  ) as Record<string, unknown>
}

function logs(): {
  tool: string
  argv: string[]
  stdin: string
  pid: number
  env: Record<string, string>
}[] {
  return box.fakeLogs(env) as never
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function until(check: () => boolean, ms: number): Promise<boolean> {
  const limit = Date.now() + ms
  while (Date.now() < limit) {
    if (check()) return true
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  return check()
}

posix('delegar (CLI falso)', () => {
  it('iniciar volta rápido, esperar dá 20 e depois 0, e resultado repete', async () => {
    const started = Date.now()
    const begun = start('orquestrador', 'FAKE:espera=4')
    expect(Date.now() - started).toBeLessThan(2000)
    expect(begun.code).toBe(0)
    expect(begun.stdout).toMatch(
      /^delegacao: g-[a-z2-7]{12}\nagente: orquestrador \(claude\)\nstatus: rodando\nPróximo: node \.agentis\/bin\/agentis\.mjs delegar esperar g-/,
    )
    const early = box.run(['delegar', 'esperar', begun.id, '--segundos', '1'], { env })
    expect(early.code).toBe(20)
    expect(early.stdout).toContain('ainda rodando')
    const done = await finish(begun.id)
    expect(done.code).toBe(0)
    expect(done.stdout.trim()).toBe('ok:orquestrador')
    const again = box.run(['delegar', 'resultado', begun.id], { env })
    expect(again).toMatchObject({ code: 0 })
    expect(again.stdout.trim()).toBe('ok:orquestrador')
  })

  it('seis níveis com profundidade 6 concluem e o sétimo é recusado sem processo', async () => {
    box.cleanup()
    sessionsBox({ config: { limites: { ...defaultConfig().limites, profundidade: 6 } } })
    const chain = ['revisor', 'analista', 'apoio', 'quinto', 'sexto', 'setimo']
    const begun = start('orquestrador', chain.map((slug) => `delegue: ${slug}`).join('\n'))
    const done = await finish(begun.id, 120)
    expect(done.code).toBe(0)
    expect(done.stdout).toContain('ok:sexto|recusou:4')
    const agents = logs().map((entry) => entry.env.AGENTIS_AGENT)
    expect(agents).toEqual(['orquestrador', 'revisor', 'analista', 'apoio', 'quinto', 'sexto'])
    expect(logs().map((entry) => entry.env.AGENTIS_DEPTH)).toEqual(['1', '2', '3', '4', '5', '6'])
    expect(logs()[5]?.env.AGENTIS_STACK).toBe('orquestrador,revisor,analista,apoio,quinto,sexto')
    expect(agents).not.toContain('setimo')
  }, 150000)

  it('com profundidade 5 o sexto nível é recusado com 4', async () => {
    const chain = ['revisor', 'analista', 'apoio', 'quinto', 'sexto']
    const begun = start('orquestrador', chain.map((slug) => `delegue: ${slug}`).join('\n'))
    const done = await finish(begun.id, 120)
    expect(done.stdout).toContain('ok:quinto|recusou:4')
    expect(logs().map((entry) => entry.env.AGENTIS_AGENT)).not.toContain('sexto')
  }, 150000)

  it('ciclo A→B→A→B: o terceiro A é recusado', async () => {
    box.cleanup()
    sessionsBox({
      config: {
        raizes: ['a'],
        agentes: {
          a: { nome: 'a', delega: ['b'], edita: true },
          b: { nome: 'b', delega: ['a'], edita: true },
        },
        limites: { ...defaultConfig().limites, profundidade: 10 },
      },
    })
    const begun = start('a', 'delegue: b\ndelegue: a\ndelegue: b\ndelegue: a')
    const done = await finish(begun.id, 120)
    expect(done.stdout).toContain('recusou:4')
    expect(logs().map((entry) => entry.env.AGENTIS_AGENT)).toEqual(['a', 'b', 'a', 'b'])
  }, 150000)

  it('teto de despachos por árvore (20) e sessões vivas', async () => {
    const root = start('orquestrador', 'FAKE:dorme')
    expect(await until(() => logs().length === 1, 15000)).toBe(true)
    const info = estado(root.id) as { trace: string; sessaoFilha: string }
    for (let index = 0; index < 19; index += 1) {
      const id = `g-${'a'.repeat(11)}${String.fromCharCode(97 + (index % 26))}`
      fs.mkdirSync(box.trusted('delegacoes', id), { recursive: true })
      fs.writeFileSync(
        box.trusted('delegacoes', id, 'estado.json'),
        JSON.stringify({
          id,
          trace: info.trace,
          status: 'concluida',
          fim: new Date().toISOString(),
        }),
      )
    }
    const file = task('filho', 'FAKE:ok')
    const refused = box.run(
      ['delegar', 'iniciar', 'revisor', '--sessao', info.sessaoFilha, '--arquivo', file],
      { env },
    )
    expect(refused.code).toBe(4)
    expect(refused.stderr).toContain('árvore')
    box.run(['delegar', 'cancelar', root.id], { env })
  })

  it('sessões vivas no projeto', () => {
    box.cleanup()
    sessionsBox({ config: { limites: { ...defaultConfig().limites, sessoesVivas: 2 } } })
    start('orquestrador', 'FAKE:dorme')
    start('orquestrador', 'FAKE:dorme')
    const third = start('orquestrador', 'FAKE:dorme')
    expect(third.code).toBe(4)
    expect(third.stderr).toContain('sessões vivas')
  })

  it('ritmo: a 11ª delegação no minuto é recusada', () => {
    box.cleanup()
    sessionsBox({ config: { limites: { ...defaultConfig().limites, sessoesVivas: 16 } } })
    for (let index = 0; index < 10; index += 1)
      expect(start('orquestrador', 'FAKE:ok').code, String(index)).toBe(0)
    const eleventh = start('orquestrador', 'FAKE:ok')
    expect(eleventh.code).toBe(4)
    expect(eleventh.stderr).toContain('último minuto')
  }, 120000)

  it('prazo: filho e neto dormindo morrem em até tempo + 12 s e o status é tempo-esgotado', async () => {
    const file = task('prazo', 'FAKE:sem-esperar\nFAKE:dorme\ndelegue: analista\nFAKE:dorme')
    const begun = box.run(
      ['delegar', 'iniciar', 'revisor', '--de', 'orquestrador', '--arquivo', file, '--tempo', '1'],
      { env },
    )
    expect(begun.code).toBe(0)
    const started = Date.now()
    expect(await until(() => logs().length === 2, 30000)).toBe(true)
    const pids = logs().map((entry) => entry.pid)
    expect(await until(() => pids.every((pid) => !alive(pid)), 75000)).toBe(true)
    expect(Date.now() - started).toBeLessThan(60000 + 12000)
    const ids = fs.readdirSync(box.trusted('delegacoes'))
    await until(() => ids.every((id) => estado(id).status !== 'rodando'), 20000)
    expect(ids.map((id) => estado(id).status)).toEqual(Array(2).fill('tempo-esgotado'))
    const id = /g-[a-z2-7]+/.exec(begun.stdout)?.[0] ?? ''
    expect(box.run(['delegar', 'resultado', id], { env }).code).toBe(5)
  }, 150000)

  it('cancelar com 3 níveis derruba todos em até 15 s', async () => {
    const begun = start(
      'orquestrador',
      'FAKE:sem-esperar\nFAKE:dorme\ndelegue: revisor\nFAKE:sem-esperar\nFAKE:dorme\ndelegue: analista\nFAKE:dorme',
    )
    expect(await until(() => logs().length === 3, 30000)).toBe(true)
    const pids = logs().map((entry) => entry.pid)
    const cancelled = box.run(['delegar', 'cancelar', begun.id], { env })
    expect(cancelled.code).toBe(0)
    expect(await until(() => pids.every((pid) => !alive(pid)), 15000)).toBe(true)
    const ids = fs.readdirSync(box.trusted('delegacoes'))
    await until(() => ids.every((id) => estado(id).status !== 'rodando'), 15000)
    expect(ids.map((id) => estado(id).status)).toEqual(Array(3).fill('cancelada'))
    expect(box.run(['delegar', 'resultado', begun.id], { env }).code).toBe(8)
  }, 90000)

  it('pai encerrado: o descendente vira cancelada', async () => {
    const begun = start('orquestrador', 'FAKE:sem-esperar\ndelegue: revisor\nFAKE:dorme')
    expect(begun.code).toBe(0)
    expect(await until(() => logs().length === 2, 30000)).toBe(true)
    const childPid = logs()[1]?.pid as number
    expect(await until(() => !alive(childPid), 20000)).toBe(true)
    const ids = fs.readdirSync(box.trusted('delegacoes'))
    await until(() => ids.every((id) => estado(id).status !== 'rodando'), 10000)
    const statuses = ids.map((id) => estado(id).status).sort()
    expect(statuses).toEqual(['cancelada', 'concluida'])
  }, 90000)

  it('cancelar por quem não iniciou é recusado', async () => {
    const begun = start('orquestrador', 'FAKE:dorme')
    expect(await until(() => logs().length === 1, 15000)).toBe(true)
    const other = box.run(['delegar', 'cancelar', begun.id], {
      env: { ...env, AGENTIS_SESSION: 's-zzzzzzzzzzzzzzzz' },
    })
    expect(other.code).toBe(2)
    expect(box.run(['delegar', 'cancelar', begun.id], { env }).code).toBe(0)
  })

  it('tarefa com metacaracteres chega idêntica, sem injeção e fora do argv', async () => {
    const nasty = [
      'FAKE:ok',
      '"; touch PWNED; "',
      '$(touch PWNED2)',
      '`touch PWNED3`',
      '\'aspas\' "duplas" ; | & > <',
      'linha1\nlinha2',
      '../../etc/passwd',
    ].join('\n')
    const byFile = start('orquestrador', nasty)
    expect((await finish(byFile.id)).code).toBe(0)
    const viaStdin = box.run(['delegar', 'iniciar', 'orquestrador', '--raiz', '--arquivo', '-'], {
      env,
      input: nasty,
    })
    expect(viaStdin.code).toBe(0)
    await finish(/g-[a-z2-7]+/.exec(viaStdin.stdout)?.[0] ?? '')
    for (const entry of logs()) {
      expect(entry.stdin).toContain(`## Tarefa\n${nasty}\n`)
      expect(entry.argv.join(' ')).not.toContain('PWNED')
      expect(entry.argv.join(' ')).not.toContain('touch')
    }
    for (const name of ['PWNED', 'PWNED2', 'PWNED3']) {
      expect(fs.existsSync(box.path(name)) || fs.existsSync(path.join(process.cwd(), name))).toBe(
        false,
      )
    }
    expect(fs.readFileSync(box.trusted('delegacoes', byFile.id, 'tarefa.md'), 'utf8')).toBe(nasty)
  })

  it('slugs inválidos dão 2 sem abrir processo', () => {
    const file = task('x', 'FAKE:ok')
    for (const slug of ['../x', 'A', 'x;y', '-rf', '', 'a'.repeat(65)]) {
      const result = box.run(['delegar', 'iniciar', slug, '--raiz', '--arquivo', file], { env })
      expect(result.code, JSON.stringify(slug)).toBe(2)
    }
    expect(logs()).toHaveLength(0)
  })

  it('arquivo fora de tarefas/ e link simbólico dão 2', () => {
    box.write('fora.md', 'FAKE:ok')
    expect(
      box.run(['delegar', 'iniciar', 'orquestrador', '--raiz', '--arquivo', 'fora.md'], { env })
        .code,
    ).toBe(2)
    expect(
      box.run(
        [
          'delegar',
          'iniciar',
          'orquestrador',
          '--raiz',
          '--arquivo',
          '.agentis/tarefas/../../fora.md',
        ],
        { env },
      ).code,
    ).toBe(2)
    fs.symlinkSync(box.path('fora.md'), box.path('.agentis', 'tarefas', 'link.md'))
    expect(
      box.run(
        ['delegar', 'iniciar', 'orquestrador', '--raiz', '--arquivo', '.agentis/tarefas/link.md'],
        { env },
      ).code,
    ).toBe(2)
    task('vazio', '')
    expect(
      box.run(
        ['delegar', 'iniciar', 'orquestrador', '--raiz', '--arquivo', '.agentis/tarefas/vazio.md'],
        { env },
      ).code,
    ).toBe(2)
    task('grande', 'x'.repeat(204801))
    expect(
      box.run(
        ['delegar', 'iniciar', 'orquestrador', '--raiz', '--arquivo', '.agentis/tarefas/grande.md'],
        { env },
      ).code,
    ).toBe(2)
    expect(logs()).toHaveLength(0)
  })

  it('ambiente apagado com --sessao: a profundidade vem do registro', async () => {
    const root = start('orquestrador', 'FAKE:dorme')
    expect(await until(() => logs().length === 1, 15000)).toBe(true)
    const info = estado(root.id) as { sessaoFilha: string }
    const file = task('filho', 'FAKE:ok')
    const child = box.run(
      ['delegar', 'iniciar', 'revisor', '--sessao', info.sessaoFilha, '--arquivo', file],
      { env: { ...env, AGENTIS_DEPTH: '0' } },
    )
    expect(child.code).toBe(0)
    expect(await until(() => logs().length === 2, 15000)).toBe(true)
    const second = logs()[1]
    expect(second?.env.AGENTIS_DEPTH).toBe('2')
    expect(second?.env.AGENTIS_STACK).toBe('orquestrador,revisor')
    expect(second?.env.AGENTIS_PARENT_SESSION).toBe(info.sessaoFilha)
  })

  it('sem contexto dá 2 e --raiz com agente que não é raiz dá 2', () => {
    const file = task('x', 'FAKE:ok')
    expect(box.run(['delegar', 'iniciar', 'revisor', '--arquivo', file], { env }).code).toBe(2)
    expect(
      box.run(['delegar', 'iniciar', 'revisor', '--raiz', '--arquivo', file], { env }).code,
    ).toBe(2)
    expect(
      box.run(['delegar', 'iniciar', 'apoio', '--de', 'orquestrador', '--arquivo', file], { env })
        .code,
    ).toBe(3)
  })

  it('o modo de despacho central recusa delegar', () => {
    const central = createSandbox({ modo: 'despacho-central' })
    try {
      const file = '.agentis/tarefas/x.md'
      central.write(file, 'x')
      expect(
        central.run(['delegar', 'iniciar', 'orquestrador', '--raiz', '--arquivo', file], { env })
          .code,
      ).toBe(2)
    } finally {
      central.cleanup()
    }
  })

  it('argv do Claude e do Codex em fotografia', () => {
    box.cleanup()
    sessionsBox({
      config: {
        sessoes: {
          comandosPermitidos: ['git status', 'npm test'],
          codexRedeNoSandbox: false,
          experimentais: false,
          claude: { orcamentoUsd: 0.2 },
          codex: { modelo: 'gpt-mini', esforco: 'low' },
        },
      },
    })
    const file = task('x', 'FAKE:ok')
    const claude = box.run(
      [
        'delegar',
        'iniciar',
        'orquestrador',
        '--raiz',
        '--arquivo',
        file,
        '--simular',
        '--ferramenta',
        'claude',
        '--json',
      ],
      { env },
    )
    const claudeBody = JSON.parse(claude.stdout) as { argv: string; env: Record<string, string> }
    expect(claudeBody.argv).toBe(
      `claude -p Execute a tarefa recebida pela entrada padrão. --agent orquestrador --output-format json --permission-mode acceptEdits --settings ${box.trusted('claude')}/settings.json --mcp-config ${box.trusted('claude')}/mcp.json --allowedTools Bash(git status*) Bash(npm test*) --max-budget-usd 0.2`,
    )
    expect(claudeBody.env.AGENTIS_AGENT).toBe('orquestrador')
    expect(fs.existsSync(box.trusted('claude'))).toBe(false)
    const codex = box.run(
      [
        'delegar',
        'iniciar',
        'orquestrador',
        '--raiz',
        '--arquivo',
        file,
        '--simular',
        '--ferramenta',
        'codex',
        '--json',
      ],
      { env },
    )
    const argv = (JSON.parse(codex.stdout) as { argv: string }).argv
    expect(argv).toContain('codex exec --cd ')
    expect(argv).toContain('--sandbox workspace-write --output-last-message ')
    expect(argv).toContain(
      '-c mcp_servers.agentis-bus.command="node" -c mcp_servers.agentis-bus.args=[',
    )
    expect(argv).toContain('-m gpt-mini -c model_reasoning_effort="low" -')
    expect(argv.endsWith(' -')).toBe(true)
    expect(argv).not.toContain('network_access')
    expect(argv).not.toContain('--ephemeral')
    expect(
      box.run(['delegar', 'iniciar', 'orquestrador', '--raiz', '--arquivo', file, '--simular'], {
        env,
      }).stdout,
    ).toContain('AGENTIS_SESSION=s-')
  })

  it('codex: network_access só com a opção, ephemeral só se o doctor confirmou', () => {
    box.cleanup()
    sessionsBox({ config: { sessoes: { ...defaultConfig().sessoes, codexRedeNoSandbox: true } } })
    fs.mkdirSync(box.trusted(), { recursive: true })
    fs.writeFileSync(
      box.trusted('ferramentas.json'),
      JSON.stringify({ codex: { ephemeral: true } }),
    )
    const file = task('x', 'FAKE:ok')
    const out = box.run(
      [
        'delegar',
        'iniciar',
        'orquestrador',
        '--raiz',
        '--arquivo',
        file,
        '--simular',
        '--ferramenta',
        'codex',
        '--json',
      ],
      { env },
    )
    const argv = (JSON.parse(out.stdout) as { argv: string }).argv
    expect(argv).toContain('-c sandbox_workspace_write.network_access=true')
    expect(argv).toContain('--ephemeral')
  })

  it('execução real do Claude: argv, ambiente e prompt', async () => {
    const begun = start('orquestrador', 'FAKE:ok')
    const done = await finish(begun.id)
    expect(done.code).toBe(0)
    const entry = logs()[0]
    expect(entry?.argv.slice(0, 6)).toEqual([
      '-p',
      'Execute a tarefa recebida pela entrada padrão.',
      '--agent',
      'orquestrador',
      '--output-format',
      'json',
    ])
    expect(entry?.env.CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH).toBe('1')
    expect(entry?.env.AGENTIS_TOOL).toBe('claude')
    expect(entry?.stdin).toMatch(
      /^AGENTIS-DESPACHO v1\nsessao: s-[a-z2-7]{16}\nagente: orquestrador\npedido-por: orquestrador\nquadro-desde: \d+\nFIM-DESPACHO\n\n## Quem você pode acionar\n- revisor \(revisor\)\n- leitor \(leitor\)\n\n## Tarefa\nFAKE:ok\n\nResponda só com o resultado final para orquestrador\.\n$/,
    )
    const settings = JSON.parse(
      fs.readFileSync(box.trusted('claude', 'settings.json'), 'utf8'),
    ) as { hooks: unknown }
    expect(JSON.stringify(settings)).toContain(box.dir)
    expect(JSON.stringify(settings)).not.toContain('$CLAUDE_PROJECT_DIR')
    expect(fs.readFileSync(box.trusted('claude', 'mcp.json'), 'utf8')).not.toContain(
      'CLAUDE_PROJECT_DIR',
    )
  })

  it('codex real: lê o arquivo -o e a persona vai no prompt', async () => {
    box.write('.agentis/agentes/orquestrador.md', '# Orquestrador\nPersona de teste\n')
    const begun = start('orquestrador', 'FAKE:ok', ['--ferramenta', 'codex'])
    const done = await finish(begun.id)
    expect(done.code).toBe(0)
    expect(done.stdout.trim()).toBe('ok:orquestrador')
    expect(
      logs()[0]?.stdin.startsWith('# Orquestrador\nPersona de teste\n\nAGENTIS-DESPACHO v1'),
    ).toBe(true)
    expect(logs()[0]?.tool).toBe('codex')
  })

  it('Gemini e Cursor dão 6 sem experimentais e funcionam com a opção', async () => {
    for (const tool of ['gemini', 'cursor']) {
      const refused = start('orquestrador', 'FAKE:ok', ['--ferramenta', tool])
      expect(refused.code, tool).toBe(6)
    }
    box.cleanup()
    sessionsBox({ config: { sessoes: { ...defaultConfig().sessoes, experimentais: true } } })
    const gemini = start('orquestrador', 'FAKE:ok', ['--ferramenta', 'gemini'])
    expect((await finish(gemini.id)).stdout.trim()).toBe('ok:orquestrador')
    expect(logs()[0]?.argv).toEqual([
      '-p',
      'Execute a tarefa recebida pela entrada padrão.',
      '-o',
      'json',
      '--approval-mode',
      'auto_edit',
    ])
    const cursor = start('orquestrador', 'FAKE:ok', ['--ferramenta', 'cursor'])
    expect((await finish(cursor.id)).stdout.trim()).toBe('ok:orquestrador')
    expect(logs()[1]?.argv.at(-1)).toContain('/tarefa.md e execute.')
    expect(logs()[1]?.argv).not.toContain('--force')
  })

  it('is_error, erro de JSON e código ≠ 0 dão falhou (1)', async () => {
    for (const [text, extra] of [
      ['FAKE:falha', []],
      ['FAKE:erro-json', []],
      ['FAKE:falha', ['--ferramenta', 'codex']],
    ] as const) {
      const begun = start('orquestrador', text, [...extra])
      const done = await finish(begun.id)
      expect(done.code, `${text} ${extra.join(' ')}`).toBe(1)
      expect(estado(begun.id).status).toBe('falhou')
      expect(done.stderr).toContain('Log:')
    }
  })

  it('resposta de 70.000 caracteres é cortada com o aviso', async () => {
    const begun = start('orquestrador', 'FAKE:resposta-grande')
    const done = await finish(begun.id)
    expect(done.code).toBe(0)
    expect(done.stdout).toContain('[resposta cortada: veja')
    expect(done.stdout.length).toBeLessThan(60200)
    expect(done.stdout.length).toBeGreaterThan(60000)
  })

  it('log sem a sentinela e com segredos redigidos', async () => {
    const begun = start('orquestrador', 'FAKE:segredo', [], {
      TEST_SECRET_TOKEN: 'SENTINELA-AGENTIS-123',
    })
    await finish(begun.id)
    const logFile = estado(begun.id).log as string
    const text = fs.readFileSync(logFile, 'utf8')
    expect(text).not.toContain('SENTINELA-AGENTIS-123')
    expect(text).not.toContain('abc123segredo')
    expect(text).not.toContain('hunter2')
    expect(text).not.toContain('sk-ant-ABCDEFGHIJKL')
    expect(text).toContain('[REDIGIDO]')
    expect(text).toContain('AGENTIS_SESSION=s-')
    expect(text).not.toContain('FAKE:segredo')
    if (process.platform !== 'win32') expect(fs.statSync(logFile).mode & 0o077).toBe(0)
  })

  it('dentro do sandbox do Codex o filho é aberto pelo supervisor do pai', async () => {
    const begun = start('orquestrador', 'delegue: revisor', ['--ferramenta', 'codex'], {
      CODEX_SANDBOX: 'seatbelt',
      CODEX_SANDBOX_NETWORK_DISABLED: '1',
    })
    expect(begun.code).toBe(0)
    const done = await finish(begun.id, 60)
    expect(done.code).toBe(0)
    expect(done.stdout).toContain('ok:orquestrador|filho(0):ok:revisor')
    const inbox = box.path('.agentis', 'run', 'pedidos')
    const relayed = fs
      .readdirSync(inbox)
      .flatMap((dir) => fs.readdirSync(path.join(inbox, dir)))
      .filter((name) => name.endsWith('.atendido'))
    expect(relayed).toHaveLength(1)
    expect(fs.existsSync(box.path('.agentis', 'run', 'delegacoes'))).toBe(false)
  }, 90000)

  it('CLI fora do PATH dá 6', () => {
    const result = start('orquestrador', 'FAKE:ok', [], { PATH: path.dirname(process.execPath) })
    expect(result.code).toBe(6)
  })

  it('resolve atalho .cmd a partir de um conteúdo de exemplo', async () => {
    const tools = (await import(pathToFileURL(box.path('.agentis', 'lib', 'tools.mjs')).href)) as {
      resolveCmdShim: (content: string, dir: string) => string | null
    }
    const content =
      '@ECHO off\r\n"%_prog%"  "%dp0%\\node_modules\\@anthropic-ai\\claude-code\\cli.js" %*\r\n'
    expect(tools.resolveCmdShim(content, path.join(os.tmpdir(), 'npm'))).toBe(
      path.join(os.tmpdir(), 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'cli.js'),
    )
    expect(tools.resolveCmdShim('echo nada', '/x')).toBeNull()
  })

  it('o status mostra as delegações e o quadro tem os eventos dos níveis', async () => {
    const begun = start('orquestrador', 'delegue: revisor')
    await finish(begun.id, 90)
    const types = box.events().map((event) => event.tipo)
    expect(types.filter((t) => t === 'despacho').length).toBeGreaterThanOrEqual(2)
    expect(types.filter((t) => t === 'comecou')).toHaveLength(2)
    expect(types.filter((t) => t === 'terminou')).toHaveLength(2)
    const status = box.statusBody(box.as(SESSION_A)) as {
      delegacoes: unknown[]
    }
    expect(status.delegacoes).toHaveLength(2)
  }, 120000)
})
