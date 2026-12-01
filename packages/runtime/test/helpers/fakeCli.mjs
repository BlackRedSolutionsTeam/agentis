import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [, , tool, ...argv] = process.argv

const VERSIONS = { claude: '2.1.332 (Claude Code)', codex: 'codex-cli 0.172.0' }

if (argv.includes('--version')) {
  process.stdout.write(`${VERSIONS[tool] ?? '1.0.0'}\n`)
  process.exit(0)
}
if (tool === 'codex' && argv[0] === 'features') {
  process.stdout.write('multi_agent stable true\n')
  process.exit(0)
}
if (tool === 'codex' && argv[0] === 'exec' && argv.includes('--help')) {
  process.stdout.write('Usage: codex exec [--ephemeral]\n')
  process.exit(0)
}

function readStdin() {
  const chunks = []
  const buffer = Buffer.alloc(65536)
  for (;;) {
    let read
    try {
      read = fs.readSync(0, buffer, 0, buffer.length, null)
    } catch (error) {
      if (error.code === 'EOF') break
      if (error.code === 'EAGAIN') continue
      break
    }
    if (read === 0) break
    chunks.push(Buffer.from(buffer.subarray(0, read)))
  }
  return Buffer.concat(chunks).toString('utf8')
}

const stdin = readStdin()
const logDir = process.env.FAKE_LOG_DIR
if (logDir) {
  const env = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (
      key.startsWith('AGENTIS_') ||
      key.startsWith('FAKE_') ||
      key === 'CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH'
    ) {
      env[key] = value
    }
  }
  const name = `${Date.now()}-${tool}-${process.pid}.json`
  fs.writeFileSync(
    path.join(logDir, name),
    JSON.stringify({
      tool,
      argv,
      stdin,
      pid: process.pid,
      ppid: process.ppid,
      cwd: process.cwd(),
      env,
    }),
  )
}

const taskStart = stdin.indexOf('## Tarefa\n')
const taskEnd = stdin.lastIndexOf('\nResponda só')
const task =
  taskStart === -1
    ? stdin
    : stdin.slice(taskStart + '## Tarefa\n'.length, taskEnd === -1 ? undefined : taskEnd)
const lines = task.split('\n')
const firstDelegation = lines.findIndex((line) => line.startsWith('delegue: '))
const own = firstDelegation === -1 ? lines : lines.slice(0, firstDelegation)
const has = (flag) => own.some((line) => line.trim() === `FAKE:${flag}`)

function delegate() {
  const index = lines.findIndex((line) => line.startsWith('delegue: '))
  if (index === -1) return ''
  const slug = lines[index].slice('delegue: '.length).trim()
  const rest =
    lines
      .slice(index + 1)
      .join('\n')
      .trim() || 'FAKE:ok'
  const dir = path.join(process.cwd(), '.agentis', 'tarefas')
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `fake-${process.pid}.md`)
  fs.writeFileSync(file, rest)
  const script = process.env.FAKE_AGENTIS
  const started = spawnSync(
    process.execPath,
    [script, 'delegar', 'iniciar', slug, '--arquivo', file],
    {
      encoding: 'utf8',
    },
  )
  if (started.status !== 0)
    return `recusou:${started.status}:${(started.stderr ?? '').split('\n')[0]}`
  const id = /delegacao: (g-[a-z2-7]+)/.exec(started.stdout)?.[1]
  if (has('sem-esperar')) return `iniciou:${id}`
  for (;;) {
    const waited = spawnSync(
      process.execPath,
      [script, 'delegar', 'esperar', id, '--segundos', '5'],
      {
        encoding: 'utf8',
      },
    )
    if (waited.status !== 20)
      return `filho(${waited.status}):${waited.stdout.trim() || waited.stderr.trim()}`
  }
}

const child = delegate()
const waitMatch = own.map((line) => /^FAKE:espera=(\d+)$/.exec(line.trim())).find(Boolean)
if (waitMatch) await new Promise((resolve) => setTimeout(resolve, Number(waitMatch[1]) * 1000))

if (has('dorme')) {
  setInterval(() => undefined, 1000)
} else {
  const agent = process.env.AGENTIS_AGENT ?? 'sem-agente'
  let text = `ok:${agent}${child ? `|${child}` : ''}`
  if (has('resposta-grande')) text = 'x'.repeat(70000)
  if (has('segredo')) {
    process.stdout.write('TOKEN=abc123segredo sk-ant-ABCDEFGHIJKL\n')
    process.stderr.write('PASSWORD=hunter2\n')
  }
  const outputIndex = argv.indexOf('--output-last-message')
  if (has('erro-json')) {
    process.stdout.write('isto nao e json\n')
  } else if (tool === 'claude') {
    const failed = has('falha')
    process.stdout.write(
      `${JSON.stringify(
        failed
          ? {
              type: 'result',
              subtype: 'error_during_execution',
              is_error: true,
              result: 'falhou de proposito',
            }
          : {
              type: 'result',
              subtype: 'success',
              is_error: false,
              result: text,
              total_cost_usd: 0.01,
            },
      )}\n`,
    )
  } else if (tool === 'codex') {
    if (has('falha')) process.exit(3)
    if (outputIndex !== -1) fs.writeFileSync(argv[outputIndex + 1], text)
  } else if (tool === 'gemini') {
    if (has('falha')) process.exit(42)
    process.stdout.write(`${JSON.stringify({ response: text })}\n`)
  } else {
    process.stdout.write(`${JSON.stringify({ result: text })}\n`)
  }
}
