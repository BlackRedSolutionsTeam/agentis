import { describe, expect, it } from 'vitest'
import { buildSnippets, MCP_REMOTE_VERSION, resolveMcpUrl, TOKEN_PLACEHOLDER } from './snippets'

const URL = 'https://agentis.exemplo.com/api/mcp'

function byId(token: string | null) {
  return new Map(buildSnippets({ url: URL, token }).map((snippet) => [snippet.id, snippet]))
}

describe('trechos por cliente', () => {
  it('traz os quatro clientes na ordem da página', () => {
    expect(buildSnippets({ url: URL, token: null }).map((snippet) => snippet.id)).toEqual([
      'claude-code',
      'cursor',
      'codex',
      'claude-desktop',
    ])
  })

  it('Claude Code usa claude mcp add com transporte http e cabeçalho Bearer', () => {
    expect(byId('agt_abc').get('claude-code')?.text).toBe(
      `claude mcp add --transport http agentis \\\n  ${URL} \\\n  --header "Authorization: Bearer agt_abc"`,
    )
  })

  it('Cursor gera JSON válido com url e headers', () => {
    const parsed: unknown = JSON.parse(byId('agt_abc').get('cursor')?.text ?? '')
    expect(parsed).toEqual({
      mcpServers: { agentis: { url: URL, headers: { Authorization: 'Bearer agt_abc' } } },
    })
    expect(byId(null).get('cursor')?.note).toContain('não foi confirmado')
  })

  it('Codex usa bearer_token_env_var e mostra o export', () => {
    const text = byId('agt_abc').get('codex')?.text ?? ''
    expect(text).toContain('[mcp_servers.agentis]')
    expect(text).toContain(`url = "${URL}"`)
    expect(text).toContain('bearer_token_env_var = "AGENTIS_TOKEN"')
    expect(text).toContain('export AGENTIS_TOKEN="agt_abc"')
  })

  it('Claude Desktop usa a ponte mcp-remote com versão fixa', () => {
    const parsed = JSON.parse(byId('agt_abc').get('claude-desktop')?.text ?? '') as {
      mcpServers: { agentis: { command: string; args: string[] } }
    }
    expect(parsed.mcpServers.agentis.command).toBe('npx')
    expect(parsed.mcpServers.agentis.args).toEqual([
      '-y',
      `mcp-remote@${MCP_REMOTE_VERSION}`,
      URL,
      '--header',
      'Authorization:Bearer agt_abc',
    ])
  })

  it('sem token revelado usa o marcador em todos os clientes', () => {
    for (const snippet of buildSnippets({ url: URL, token: null })) {
      expect(snippet.text).toContain(TOKEN_PLACEHOLDER)
    }
  })

  it('usa a origem quando a API não informa a URL do MCP', () => {
    expect(resolveMcpUrl('', 'http://localhost:5173')).toBe('http://localhost:5173/api/mcp')
    expect(resolveMcpUrl(' http://x/api/mcp ', 'http://localhost:5173')).toBe('http://x/api/mcp')
  })

  it('em dev, a URL da API em localhost vira a origem do site, que passa pelo proxy do Vite', () => {
    expect(resolveMcpUrl('http://localhost:3000/api/mcp', 'http://127.0.0.1:5173')).toBe(
      'http://127.0.0.1:5173/api/mcp',
    )
  })

  it('em produção mantém a URL pública configurada', () => {
    expect(resolveMcpUrl('https://api.exemplo.com/api/mcp', 'https://app.exemplo.com')).toBe(
      'https://api.exemplo.com/api/mcp',
    )
  })

  it('o trecho do Claude Code fica em três linhas com continuação', () => {
    const text = byId('agt_abc').get('claude-code')?.text ?? ''
    expect(text.split('\n')).toHaveLength(3)
    expect(
      text
        .split('\n')
        .slice(0, 2)
        .every((line) => line.endsWith(' \\')),
    ).toBe(true)
  })
})
