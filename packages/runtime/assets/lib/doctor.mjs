import fs from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import {
  findRoot,
  layoutOf,
  loadConfig,
  readJson,
  writeJsonAtomic,
  RUNTIME_VERSION,
} from './root.mjs'
import { sha256Hex } from './hash.mjs'
import { write, writeJson } from './output.mjs'
import { clearStaleLock, lockInfo } from './lock.mjs'
import { readAllEvents, tailSeq } from './events.mjs'
import { rebuildState, readState, transact } from './state.mjs'
import { listSessions, markAbandoned, sessionAlive } from './session.mjs'
import { isGitRepo } from './git.mjs'
import { resolveBinary, EXECUTABLES } from './tools.mjs'
import { cleanOldLogs } from './delegate.mjs'
import { iniciar } from './launch.mjs'
import { pidAlive } from './processes.mjs'

const MIN_VERSIONS = { claude: [2, 1, 332], codex: [0, 172, 0] }
const MB = 1024 * 1024

function versionOf(text) {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(text)
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null
}

function atLeast(found, min) {
  for (let index = 0; index < 3; index += 1) {
    if (found[index] !== min[index]) return found[index] > min[index]
  }
  return true
}

function run(binary, args, timeout = 8000) {
  const result = spawnSync(binary.bin, [...binary.prefix, ...args], {
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
    timeout,
  })
  return { ok: result.status === 0, text: `${result.stdout ?? ''}${result.stderr ?? ''}` }
}

function checkMcp(script, cwd) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, 'mcp'], {
      cwd,
      stdio: ['pipe', 'pipe', 'ignore'],
      shell: false,
    })
    let buffer = ''
    let finished = false
    const done = (ok, detail) => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      child.kill()
      resolve({ ok, detail })
    }
    const timer = setTimeout(() => done(false, 'sem resposta em 8 s'), 8000)
    child.on('error', (error) => done(false, error.message))
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      for (const line of buffer.split('\n')) {
        if (!line.trim()) continue
        try {
          const message = JSON.parse(line)
          if (message.id === 2)
            done(
              Array.isArray(message.result?.tools),
              `${message.result?.tools?.length ?? 0} ferramentas`,
            )
        } catch {
          continue
        }
      }
    })
    const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`)
    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'doctor', version: '1' },
      },
    })
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
  })
}

function installedIn(root, tool) {
  const files = {
    claude: ['.claude/settings.local.json', '.mcp.json'],
    codex: ['.codex/config.toml', '.codex/hooks.json'],
    cursor: ['.cursor/mcp.json', '.cursor/hooks.json'],
    gemini: ['.gemini/settings.json'],
  }[tool]
  return files.some((file) => {
    try {
      const text = fs.readFileSync(path.join(root, file), 'utf8')
      return text.includes('agentis-bus') || text.includes('.agentis/bin/agentis.mjs')
    } catch {
      return false
    }
  })
}

export async function runDoctor(flags) {
  const items = []
  const add = (estado, nome, detalhe = '') => items.push({ estado, nome, detalhe })
  const major = Number(process.versions.node.split('.')[0])
  add(major >= 18 ? 'ok' : 'falha', 'Node 18 ou mais novo', process.versions.node)
  const git = spawnSync('git', ['--version'], { encoding: 'utf8', shell: false, windowsHide: true })
  add(git.status === 0 ? 'ok' : 'falha', 'git instalado', (git.stdout ?? '').trim())

  let root
  try {
    root = findRoot(process.cwd())
  } catch (error) {
    add('falha', 'raiz e agentis.json', error.message)
    return finish(items, flags)
  }
  const config = loadConfig(root)
  const layout = layoutOf(root)
  add('ok', 'raiz e agentis.json', root)
  const repo = isGitRepo(root)
  add(
    repo ? 'ok' : 'aviso',
    'repositório git',
    repo ? '' : 'sem git, alterações pré-existentes não são detectadas',
  )

  if (flags.reparar) {
    const cleared = clearStaleLock(root)
    transact(root, {}, () => undefined)
    const state = rebuildState(root)
    writeJsonAtomic(layout.estado, state)
    for (const session of listSessions(root)) {
      if (session.status === 'ativa' && session.pid && !pidAlive(session.pid))
        markAbandoned(root, session)
    }
    add(
      'ok',
      'reparo',
      cleared ? 'lock velho liberado, estado reconstruído' : 'estado reconstruído',
    )
  }
  if (flags.limpar) add('ok', 'limpeza', `${cleanOldLogs(layout)} item(ns) antigos apagados`)

  const manifest = readJson(layout.manifesto)
  if (!manifest?.arquivos) add('falha', 'manifesto', 'manifesto.json ausente ou ilegível')
  else {
    const bad = []
    for (const [name, expected] of Object.entries(manifest.arquivos)) {
      try {
        const actual = `sha256:${sha256Hex(fs.readFileSync(path.join(layout.agentis, name)))}`
        if (actual !== expected) bad.push(name)
      } catch {
        bad.push(name)
      }
    }
    add(bad.length === 0 ? 'ok' : 'falha', 'manifesto contra bin/ e lib/', bad.join(', '))
  }

  const lock = lockInfo(root)
  if (!lock) add('ok', 'lock do quadro', 'livre')
  else if (lock.stale) add('falha', 'lock do quadro', 'lock velho: rode doctor --reparar')
  else add('ok', 'lock do quadro', `em uso por pid ${lock.owner?.pid}`)

  const stored = readJson(layout.estado)
  const tail = tailSeq(layout.events)
  const fresh = (stored?.ultimoSeq ?? 0) === tail
  add(
    fresh ? 'ok' : 'falha',
    'estado contra eventos',
    fresh ? `seq ${tail}` : 'estado defasado: rode doctor --reparar',
  )
  const { invalid } = readAllEvents(layout.events)
  add(invalid === 0 ? 'ok' : 'aviso', 'linhas inválidas em events.jsonl', String(invalid))
  let size
  try {
    size = fs.statSync(layout.events).size
  } catch {
    size = 0
  }
  add(size > 20 * MB ? 'aviso' : 'ok', 'tamanho do events.jsonl', `${(size / MB).toFixed(1)} MB`)
  const dead = listSessions(root).filter((s) => s.status === 'ativa' && s.pid && !sessionAlive(s))
  add(
    dead.length === 0 ? 'ok' : 'falha',
    'sessões ativas com pid morto',
    dead.map((s) => s.id).join(', '),
  )

  const tools = [...new Set([...config.destinos, config.ferramentaPadrao])].filter(
    (t) => MIN_VERSIONS[t],
  )
  for (const tool of tools) {
    const binary = resolveBinary(EXECUTABLES[tool])
    if (!binary) {
      add('falha', `CLI ${EXECUTABLES[tool]}`, 'não achei no PATH')
      continue
    }
    const out = run(binary, ['--version'])
    const found = versionOf(out.text)
    if (!out.ok || !found)
      add('falha', `CLI ${EXECUTABLES[tool]}`, `versão ilegível: ${out.text.trim().slice(0, 80)}`)
    else
      add(
        atLeast(found, MIN_VERSIONS[tool]) ? 'ok' : 'falha',
        `CLI ${EXECUTABLES[tool]}`,
        `${found.join('.')} (mínimo ${MIN_VERSIONS[tool].join('.')})`,
      )
    if (tool === 'codex') {
      const features = run(binary, ['features', 'list'])
      const lines = features.text
        .split('\n')
        .filter((l) => /^multi_agent(_v2)?\s/.test(l))
        .map((l) => l.trim().replace(/\s+/g, ' '))
      add(
        'aviso',
        'Codex: ganchos',
        'só rodam em projeto confiável e depois de aprovados em /hooks; o codex exec ignora a configuração do projeto enquanto ele não for confiável (a confiança é gravada em ~/.codex pelo próprio Codex)',
      )
      if (lines.length > 0) add('ok', 'Codex: sub-agentes', lines.join('; '))
      const help = run(binary, ['exec', '--help'])
      const previous = readJson(layout.ferramentas, {})
      writeJsonAtomic(layout.ferramentas, {
        ...previous,
        codex: { ephemeral: help.text.includes('--ephemeral') },
      })
      add(
        'ok',
        'Codex: --ephemeral',
        help.text.includes('--ephemeral') ? 'disponível' : 'indisponível',
      )
    }
  }
  for (const tool of config.destinos) {
    add(
      installedIn(root, tool) ? 'ok' : 'aviso',
      `instalação em ${tool}`,
      installedIn(root, tool) ? '' : 'não instalado: rode instalar, ou use iniciar',
    )
  }
  const script = path.join(layout.bin, 'agentis.mjs')
  const mcp = await checkMcp(script, root)
  add(mcp.ok ? 'ok' : 'falha', 'servidor MCP', mcp.detail)
  if (config.modo === 'sessoes') {
    for (const tool of ['claude', 'codex']) {
      if (!config.destinos.includes(tool) || config.raizes.length === 0) continue
      try {
        iniciar({ root, config, layout, env: process.env, cwd: root }, config.raizes[0], {
          raiz: true,
          simular: true,
          ferramenta: tool,
          tarefa: 'teste',
        })
        add('ok', `delegar iniciar --simular (${tool})`)
      } catch (error) {
        add('falha', `delegar iniciar --simular (${tool})`, error.message)
      }
    }
    add(
      'aviso',
      'limite do Bash do Claude',
      'O Bash do Claude vence em 2 min por padrão; use delegar esperar --segundos 110 ou menos.',
    )
  }
  readState(root)
  add('ok', 'versão do runtime', RUNTIME_VERSION)
  return finish(items, flags)
}

function finish(items, flags) {
  const failed = items.some((item) => item.estado === 'falha')
  if (flags.json) {
    writeJson({ ok: !failed, itens: items })
  } else {
    const mark = { ok: '✓', falha: '✗', aviso: '!' }
    write(
      items
        .map((i) => `${mark[i.estado]} ${i.nome}${i.detalhe ? `: ${i.detalhe}` : ''}`)
        .join('\n'),
    )
  }
  return failed ? 1 : 0
}
