import {
  BOARD_TOOL_NAMES,
  DISPATCH_TOOL_NAMES,
  SESSION_TOOL_NAMES,
  MCP_SERVER_NAME,
  RUNTIME_COMMAND,
  type RuntimeFileOptions,
  type RuntimeTool,
} from './contract'

type HookEvent =
  | 'session-start'
  | 'pre-edit'
  | 'post-edit'
  | 'post-read'
  | 'post-shell'
  | 'turn-end'
  | 'subagent-stop'
  | 'session-end'

const SCRIPT = '.agentis/bin/agentis.mjs'

const HOOK_COMMANDS: Record<RuntimeTool, (event: HookEvent) => string> = {
  claude: (event) => `node "$CLAUDE_PROJECT_DIR/${SCRIPT}" guard claude ${event}`,
  codex: (event) => `node "$(git rev-parse --show-toplevel)/${SCRIPT}" guard codex ${event}`,
  cursor: (event) => `${RUNTIME_COMMAND} guard cursor ${event}`,
  gemini: (event) => `node "$GEMINI_PROJECT_DIR/${SCRIPT}" guard gemini ${event}`,
}

const PROTECTED_AREAS = [
  'bin/**',
  'lib/**',
  'config/**',
  'bus/**',
  'run/**',
  'logs/**',
  'backup/**',
  'agentes/**',
]
const PROTECTED_FILES = ['agentis.json', 'manifesto.json', '.gitignore', 'LEIA-ME.md', '*.agent']

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}

function command(tool: RuntimeTool, event: HookEvent): string {
  return HOOK_COMMANDS[tool](event)
}

function mcpToolNames(options: RuntimeFileOptions): string[] {
  return [
    ...(options.board ? BOARD_TOOL_NAMES : []),
    ...DISPATCH_TOOL_NAMES,
    ...(options.sessions ? SESSION_TOOL_NAMES : []),
  ]
}

function claudeAllow(options: RuntimeFileOptions): string[] {
  const tools = mcpToolNames(options)
  const commands = [
    'status*',
    ...(options.board
      ? ['read*', 'post*', 'claim*', 'release*', 'check*', 'baseline*', 'reconcile*']
      : []),
    'despacho*',
    ...(options.sessions ? ['delegar*'] : []),
    'doctor',
  ]
  return [
    ...tools.map((name) => `mcp__${MCP_SERVER_NAME}__${name}`),
    ...commands.map((name) => `Bash(${RUNTIME_COMMAND} ${name})`),
  ]
}

function claudeDeny(): string[] {
  const edits = [
    ...PROTECTED_AREAS.map((area) => `.agentis/${area}`),
    ...PROTECTED_FILES.map((file) => `.agentis/${file}`),
  ]
  return [
    ...edits.flatMap((target) => [`Edit(${target})`, `Write(${target})`]),
    `Bash(${RUNTIME_COMMAND} instalar*)`,
    `Bash(${RUNTIME_COMMAND} desinstalar*)`,
    `Bash(${RUNTIME_COMMAND} doctor --*)`,
  ]
}

function claudeHooks(): Record<string, unknown> {
  const hook = (event: HookEvent, timeout: number) => ({
    type: 'command',
    command: command('claude', event),
    timeout,
  })
  const edits = 'Edit|Write|MultiEdit|NotebookEdit'
  return {
    SessionStart: [{ hooks: [hook('session-start', 30)] }],
    PreToolUse: [{ matcher: edits, hooks: [hook('pre-edit', 20)] }],
    PostToolUse: [
      { matcher: edits, hooks: [hook('post-edit', 20)] },
      { matcher: 'Read', hooks: [hook('post-read', 10)] },
      { matcher: 'Bash', hooks: [hook('post-shell', 20)] },
    ],
    Stop: [{ hooks: [hook('turn-end', 30)] }],
    SubagentStop: [{ hooks: [hook('subagent-stop', 30)] }],
    SessionEnd: [{ hooks: [hook('session-end', 30)] }],
  }
}

function claudeSettings(options: RuntimeFileOptions): string {
  const settings: Record<string, unknown> = {
    env: { CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH: '1' },
    permissions: { allow: claudeAllow(options), deny: claudeDeny() },
  }
  if (options.board) settings.hooks = claudeHooks()
  return json(settings)
}

function claudeMcp(): string {
  return json({
    mcpServers: {
      [MCP_SERVER_NAME]: {
        command: 'node',
        args: ['${CLAUDE_PROJECT_DIR:-.}/.agentis/bin/agentis.mjs', 'mcp'],
      },
    },
  })
}

function codexConfig(): string {
  return [
    '# agentis:begin',
    `[mcp_servers.${MCP_SERVER_NAME}]`,
    'command = "node"',
    'args = [".agentis/bin/agentis.mjs", "mcp"]',
    'startup_timeout_sec = 20',
    'tool_timeout_sec = 150',
    'env_vars = ["AGENTIS_SESSION", "AGENTIS_AGENT", "AGENTIS_TOOL", "AGENTIS_TRACE", "AGENTIS_DELEGATION", "AGENTIS_PARENT_SESSION", "AGENTIS_DEPTH", "AGENTIS_STACK", "AGENTIS_DEADLINE"]',
    '# agentis:end',
    '',
  ].join('\n')
}

function codexHooks(): string {
  const hook = (event: HookEvent, extra: Record<string, unknown> = {}) => ({
    type: 'command',
    command: command('codex', event),
    timeout: 30,
    ...extra,
  })
  return json({
    hooks: {
      SessionStart: [{ hooks: [hook('session-start')] }],
      PreToolUse: [
        {
          matcher: '^apply_patch$',
          hooks: [hook('pre-edit', { statusMessage: 'Agentis: conferindo o quadro' })],
        },
      ],
      PostToolUse: [
        { matcher: '^apply_patch$', hooks: [hook('post-edit')] },
        { matcher: '.*', hooks: [hook('post-shell')] },
      ],
      Stop: [{ hooks: [hook('turn-end')] }],
      SessionEnd: [{ hooks: [hook('session-end')] }],
    },
  })
}

function cursorMcp(): string {
  return json({
    mcpServers: {
      [MCP_SERVER_NAME]: {
        command: 'node',
        args: ['${workspaceFolder}/.agentis/bin/agentis.mjs', 'mcp'],
      },
    },
  })
}

function cursorHooks(): string {
  return json({
    version: 1,
    hooks: {
      sessionStart: [{ command: command('cursor', 'session-start') }],
      preToolUse: [{ command: command('cursor', 'pre-edit'), failClosed: true, timeout: 30 }],
      afterFileEdit: [{ command: command('cursor', 'post-edit') }],
      afterShellExecution: [{ command: command('cursor', 'post-shell') }],
      stop: [{ command: command('cursor', 'turn-end') }],
      sessionEnd: [{ command: command('cursor', 'session-end') }],
    },
  })
}

function geminiSettings(options: RuntimeFileOptions): string {
  const hook = (name: string, event: HookEvent, timeout: number) => ({
    type: 'command',
    name,
    command: command('gemini', event),
    timeout,
  })
  const settings: Record<string, unknown> = {
    mcpServers: {
      [MCP_SERVER_NAME]: {
        command: 'node',
        args: ['.agentis/bin/agentis.mjs', 'mcp'],
        cwd: '.',
        trust: true,
        includeTools: mcpToolNames(options),
        timeout: 150000,
      },
    },
  }
  if (options.board) {
    settings.hooks = {
      SessionStart: [{ hooks: [hook('agentis-inicio', 'session-start', 30000)] }],
      BeforeTool: [
        { matcher: 'write_file|replace', hooks: [hook('agentis-guarda', 'pre-edit', 30000)] },
      ],
      AfterTool: [
        { matcher: 'write_file|replace', hooks: [hook('agentis-alterou', 'post-edit', 30000)] },
        { matcher: 'read_file|read_many_files', hooks: [hook('agentis-leu', 'post-read', 15000)] },
        { matcher: 'run_shell_command', hooks: [hook('agentis-shell', 'post-shell', 30000)] },
      ],
      AfterAgent: [{ hooks: [hook('agentis-turno', 'turn-end', 30000)] }],
      SessionEnd: [{ hooks: [hook('agentis-fim', 'session-end', 30000)] }],
    }
  }
  return json(settings)
}

export const GITIGNORE_CONTENT = 'bus/\nrun/\nlogs/\ntarefas/\nbackup/\n'

export function toolConfigFiles(
  tool: RuntimeTool,
  options: RuntimeFileOptions,
): { path: string; content: string }[] {
  const base = `.agentis/config/${tool}`
  if (tool === 'claude') {
    return [
      { path: `${base}/mcp.json`, content: claudeMcp() },
      { path: `${base}/settings.json`, content: claudeSettings(options) },
    ]
  }
  if (tool === 'codex') {
    const files = [{ path: `${base}/config.toml`, content: codexConfig() }]
    if (options.board) files.push({ path: `${base}/hooks.json`, content: codexHooks() })
    return files
  }
  if (tool === 'cursor') {
    const files = [{ path: `${base}/mcp.json`, content: cursorMcp() }]
    if (options.board) files.push({ path: `${base}/hooks.json`, content: cursorHooks() })
    return files
  }
  return [{ path: `${base}/settings.json`, content: geminiSettings(options) }]
}
