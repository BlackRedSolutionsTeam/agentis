export type ClientId = 'claude-code' | 'cursor' | 'codex' | 'claude-desktop'

export interface Snippet {
  id: ClientId
  label: string
  file: string
  language: 'shell' | 'json' | 'toml'
  text: string
  note: string | null
}

export const TOKEN_PLACEHOLDER = '<SEU_TOKEN>'
export const MCP_REMOTE_VERSION = '0.17.2'

export interface SnippetInput {
  url: string
  token: string | null
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 2)
}

export function buildSnippets({ url, token }: SnippetInput): Snippet[] {
  const secret = token ?? TOKEN_PLACEHOLDER
  return [
    {
      id: 'claude-code',
      label: 'Claude Code',
      file: 'Terminal',
      language: 'shell',
      text: `claude mcp add --transport http agentis \\\n  ${url} \\\n  --header "Authorization: Bearer ${secret}"`,
      note: null,
    },
    {
      id: 'cursor',
      label: 'Cursor',
      file: '.cursor/mcp.json',
      language: 'json',
      text: json({
        mcpServers: { agentis: { url, headers: { Authorization: `Bearer ${secret}` } } },
      }),
      note: 'O formato de cabeçalhos do Cursor não foi confirmado na documentação atual. Se não conectar, confira a página de MCP do Cursor.',
    },
    {
      id: 'codex',
      label: 'Codex',
      file: '~/.codex/config.toml',
      language: 'toml',
      text: `[mcp_servers.agentis]\nurl = "${url}"\nbearer_token_env_var = "AGENTIS_TOKEN"\n\n# no terminal, antes de abrir o Codex:\n# export AGENTIS_TOKEN="${secret}"`,
      note: null,
    },
    {
      id: 'claude-desktop',
      label: 'Claude Desktop',
      file: 'claude_desktop_config.json',
      language: 'json',
      text: json({
        mcpServers: {
          agentis: {
            command: 'npx',
            args: [
              '-y',
              `mcp-remote@${MCP_REMOTE_VERSION}`,
              url,
              '--header',
              `Authorization:Bearer ${secret}`,
            ],
          },
        },
      }),
      note: 'O Claude Desktop usa a ponte mcp-remote (pacote de terceiros, exige Node instalado).',
    },
  ]
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname
  } catch {
    return null
  }
}

function isLoopback(url: string): boolean {
  const hostname = hostnameOf(url)
  return hostname !== null && LOOPBACK_HOSTS.has(hostname)
}

export function resolveMcpUrl(configured: string, origin: string): string {
  const fromOrigin = `${origin}/api/mcp`
  const value = configured.trim()
  if (value === '') return fromOrigin
  return isLoopback(value) && isLoopback(origin) ? fromOrigin : value
}
