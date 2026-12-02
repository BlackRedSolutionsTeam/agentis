const fallbackOrigin = import.meta.env.DEV
  ? 'http://localhost:5173'
  : 'https://app.agentis.blackred.com.br'
const appOrigin = (import.meta.env.PUBLIC_APP_URL ?? fallbackOrigin).replace(/\/$/, '')

export const APP_URL = `${appOrigin}/app`
export const SIGNUP_URL = `${appOrigin}/cadastro`
export const SITE_NAME = 'Agentis'
export const SITE_DESCRIPTION =
  'Monte times de agentes de IA num canvas: orquestradores, sub-agentes e skills, com servidor MCP para Claude Code, Cursor, Codex e Claude Desktop.'
