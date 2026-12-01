import fs from 'node:fs'
import path from 'node:path'
import { TOOLS, readJson, writeFileAtomic, layoutOf } from './root.mjs'
import { fail } from './output.mjs'
import { redact } from './redact.mjs'

export const EXECUTABLES = {
  claude: 'claude',
  codex: 'codex',
  gemini: 'gemini',
  cursor: 'cursor-agent',
}
export const EXPERIMENTAL = ['cursor', 'gemini']
const FORWARDED_ENV = [
  'AGENTIS_SESSION',
  'AGENTIS_PARENT_SESSION',
  'AGENTIS_TRACE',
  'AGENTIS_AGENT',
  'AGENTIS_TOOL',
  'AGENTIS_DELEGATION',
  'AGENTIS_DEPTH',
  'AGENTIS_STACK',
  'AGENTIS_DEADLINE',
]
export const CLAUDE_TASK_PROMPT = 'Execute a tarefa recebida pela entrada padrão.'

function pathEntries(env) {
  const raw = env.PATH ?? env.Path ?? ''
  return raw.split(path.delimiter).filter((entry) => entry !== '')
}

function extensions(env) {
  if (process.platform !== 'win32') return ['']
  const raw = env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD'
  return ['', ...raw.split(';').filter((ext) => ext !== '')]
}

export function findExecutable(name, env = process.env) {
  for (const dir of pathEntries(env)) {
    for (const ext of extensions(env)) {
      const candidate = path.join(dir, name + ext)
      try {
        if (!fs.statSync(candidate).isFile()) continue
        if (process.platform !== 'win32') fs.accessSync(candidate, fs.constants.X_OK)
        return candidate
      } catch {
        continue
      }
    }
  }
  return null
}

export function resolveCmdShim(content, dir) {
  const match = /"%dp0%\\([^"]+\.(?:c|m)?js)"/i.exec(content)
  if (!match) return null
  return path.join(dir, ...match[1].split('\\'))
}

export function resolveBinary(name, env = process.env) {
  const found = findExecutable(name, env)
  if (!found) return null
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(found)) {
    const target = resolveCmdShim(fs.readFileSync(found, 'utf8'), path.dirname(found))
    if (!target || !fs.existsSync(target)) return null
    return { bin: process.execPath, prefix: [target], display: found }
  }
  return { bin: found, prefix: [], display: found }
}

export function pickTool(config, para, flag, env = process.env) {
  const candidates = [
    flag,
    config.agentes[para]?.ferramenta,
    env.AGENTIS_TOOL,
    config.ferramentaPadrao,
  ]
  const tool = candidates.find((value) => TOOLS.includes(value))
  if (!tool) return fail(2, 'Ferramenta desconhecida: use claude, codex, gemini ou cursor.')
  if (EXPERIMENTAL.includes(tool) && !config.sessoes.experimentais) {
    fail(
      6,
      `Sessões novas em ${tool} são experimentais e estão desligadas (sessoes.experimentais em agentis.json).`,
    )
  }
  return tool
}

export function checkSandbox(tool, config, env = process.env) {
  if (
    tool === 'codex' &&
    env.CODEX_SANDBOX_NETWORK_DISABLED === '1' &&
    !config.sessoes.codexRedeNoSandbox
  ) {
    fail(
      6,
      "Este Codex está num sandbox sem rede: ative 'Rede no sandbox do Codex' no Agentis ou rode o Codex com -c sandbox_workspace_write.network_access=true",
    )
  }
}

function jsonText(root) {
  return JSON.stringify(root).slice(1, -1)
}

export function writeClaudeRunFiles(root, dry = false) {
  const layout = layoutOf(root)
  const out = {}
  for (const name of ['settings.json', 'mcp.json']) {
    const source = path.join(layout.config, 'claude', name)
    let text
    try {
      text = fs.readFileSync(source, 'utf8')
    } catch {
      return fail(
        6,
        `Falta .agentis/config/claude/${name}: exporte o time com Claude Code marcado.`,
      )
    }
    const replaced = text
      .split('${CLAUDE_PROJECT_DIR:-.}')
      .join(jsonText(root))
      .split('$CLAUDE_PROJECT_DIR')
      .join(jsonText(root))
    const target = path.join(layout.claudeRun, name)
    if (!dry) writeFileAtomic(target, replaced)
    out[name === 'settings.json' ? 'settings' : 'mcp'] = target
  }
  return out
}

function codexConfigArgs(root, config) {
  const script = path.join(root, '.agentis', 'bin', 'agentis.mjs')
  const args = [
    '-c',
    `mcp_servers.agentis-bus.command=${JSON.stringify('node')}`,
    '-c',
    `mcp_servers.agentis-bus.args=[${JSON.stringify(script)},${JSON.stringify('mcp')}]`,
    '-c',
    `mcp_servers.agentis-bus.env_vars=${JSON.stringify(FORWARDED_ENV)}`,
    '-c',
    'mcp_servers.agentis-bus.default_tools_approval_mode="approve"',
  ]
  if (config.sessoes.codexRedeNoSandbox)
    args.push('-c', 'sandbox_workspace_write.network_access=true')
  return args
}

export function codexSupportsEphemeral(root) {
  return readJson(layoutOf(root).ferramentas, {})?.codex?.ephemeral === true
}

export function buildInvocation(tool, input) {
  const { root, config, para, gid, taskFile, outputFile, git } = input
  if (tool === 'claude') {
    const files = writeClaudeRunFiles(root, input.dry)
    const args = [
      '-p',
      CLAUDE_TASK_PROMPT,
      '--agent',
      para,
      '--output-format',
      'json',
      '--permission-mode',
      'acceptEdits',
      '--settings',
      files.settings,
      '--mcp-config',
      files.mcp,
    ]
    const commands = config.sessoes.comandosPermitidos
    if (commands.length > 0) args.push('--allowedTools', ...commands.map((cmd) => `Bash(${cmd}*)`))
    if (config.sessoes.claude.orcamentoUsd !== null) {
      args.push('--max-budget-usd', String(config.sessoes.claude.orcamentoUsd))
    }
    return { name: 'claude', args, env: { CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH: '1' } }
  }
  if (tool === 'codex') {
    const args = [
      'exec',
      '--cd',
      root,
      '--sandbox',
      'workspace-write',
      '--output-last-message',
      outputFile,
      ...codexConfigArgs(root, config),
    ]
    if (!git) args.push('--skip-git-repo-check')
    if (codexSupportsEphemeral(root)) args.push('--ephemeral')
    const { modelo, esforco } = config.sessoes.codex
    if (modelo) args.push('-m', modelo)
    if (esforco) args.push('-c', `model_reasoning_effort=${JSON.stringify(esforco)}`)
    args.push('-')
    return { name: 'codex', args, env: {} }
  }
  if (tool === 'gemini') {
    return {
      name: 'gemini',
      args: ['-p', CLAUDE_TASK_PROMPT, '-o', 'json', '--approval-mode', 'auto_edit'],
      env: {},
    }
  }
  return {
    name: 'cursor-agent',
    args: [
      '-p',
      '--output-format',
      'json',
      '--workspace',
      root,
      `Leia a tarefa em ${taskFile} e execute.`,
    ],
    env: {},
    gid,
  }
}

export function interactiveInvocation(tool, root, config, agente, dry = false) {
  if (tool === 'claude') {
    const files = writeClaudeRunFiles(root, dry)
    return {
      name: 'claude',
      args: ['--agent', agente, '--settings', files.settings, '--mcp-config', files.mcp],
    }
  }
  if (tool === 'codex') {
    return {
      name: 'codex',
      args: ['--cd', root, ...codexConfigArgs(root, config), `$agentis-${agente}`],
    }
  }
  return fail(6, 'agentis iniciar só funciona com claude e codex.')
}

function parseJson(text) {
  try {
    const value = JSON.parse(text)
    if (Array.isArray(value)) {
      return (
        [...value].reverse().find((item) => item && item.type === 'result') ??
        value[value.length - 1]
      )
    }
    return value
  } catch {
    return null
  }
}

function tail(text) {
  return redact(text.trim().split('\n').slice(-5).join('\n')).slice(0, 800)
}

export function parseResponse(tool, result) {
  const { exitCode, stdout, stderr, outputFile } = result
  if (tool === 'codex') {
    let text
    try {
      text = fs.readFileSync(outputFile, 'utf8')
    } catch {
      text = ''
    }
    if (text.trim() === '') text = stdout
    if (exitCode !== 0)
      return {
        ok: false,
        text: '',
        message: `O Codex saiu com código ${exitCode}. ${tail(stderr || stdout)}`,
      }
    return { ok: true, text }
  }
  const data = parseJson(stdout)
  if (tool === 'gemini' && (exitCode === 42 || exitCode === 53)) {
    const motivo = exitCode === 42 ? 'entrada inválida' : 'limite de turnos'
    return {
      ok: false,
      text: '',
      message: `O Gemini falhou (${motivo}, código ${exitCode}). ${tail(stderr)}`,
    }
  }
  if (exitCode !== 0) {
    const detail = redact(String(data?.result ?? data?.error?.message ?? tail(stderr || stdout)))
    return {
      ok: false,
      text: '',
      message: `A sessão saiu com código ${exitCode}. ${detail}`,
      cost: data?.total_cost_usd,
    }
  }
  if (!data || typeof data !== 'object') {
    return { ok: false, text: '', message: `Resposta ilegível (não é JSON). ${tail(stdout)}` }
  }
  if (tool === 'gemini') {
    if (data.error)
      return { ok: false, text: '', message: String(data.error.message ?? data.error) }
    return { ok: true, text: String(data.response ?? '') }
  }
  if (data.is_error === true || (data.subtype !== undefined && data.subtype !== 'success')) {
    return {
      ok: false,
      text: '',
      message: redact(
        `A sessão terminou com erro (${data.subtype ?? 'is_error'}). ${data.result ?? ''}`.trim(),
      ),
      cost: data.total_cost_usd,
    }
  }
  return { ok: true, text: String(data.result ?? ''), cost: data.total_cost_usd }
}

export function buildPrompt(input) {
  const list =
    input.delega.length > 0
      ? input.delega.map((a) => `- ${a.slug} (${a.nome})`).join('\n')
      : 'ninguém'
  const head = input.persona ? `${input.persona.trimEnd()}\n\n` : ''
  return [
    `${head}AGENTIS-DESPACHO v1`,
    `sessao: ${input.sessao}`,
    `agente: ${input.agente}`,
    `pedido-por: ${input.de}`,
    `quadro-desde: ${input.seq}`,
    'FIM-DESPACHO',
    '',
    '## Quem você pode acionar',
    list,
    '',
    '## Tarefa',
    input.tarefa,
    '',
    `Responda só com o resultado final para ${input.de}.`,
    '',
  ].join('\n')
}
