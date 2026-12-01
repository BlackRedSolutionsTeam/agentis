const MASK = '[REDIGIDO]'

const PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g,
  /\bBearer\s+[\w.~+/=-]+/gi,
  /\b(?:sk-ant-|sk-|ghp_|gho_|github_pat_|AKIA|xox[abp]-|AIza)[\w-]{6,}/g,
  /\b[\w-]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|PWD|SENHA)[\w-]*["']?\s*[=:]\s*(?:"[^"]*"|'[^']*'|\S+)/gi,
  /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]*:[^\s@/]+@/gi,
  /\bBasic\s+[A-Za-z0-9+/=]{6,}/g,
]

export function quoteUntrusted(text, max = 200) {
  return JSON.stringify({ dados_nao_confiaveis: stripControls(redact(text)).slice(0, max) })
}

export function redact(text) {
  let out = String(text)
  for (const pattern of PATTERNS) out = out.replace(pattern, MASK)
  return out
}

function stripControls(text) {
  let out = ''
  for (const char of text) {
    const code = char.codePointAt(0)
    if (char === '\n' || (code >= 32 && code !== 127 && !(code >= 128 && code < 160))) out += char
  }
  return out
}

export function sanitizeSummary(text, max = 2000) {
  let out = stripControls(String(text ?? ''))
  out = redact(out)
  out = out.replace(/<!--\s*agentis:/gi, '<!-- agentis :')
  out = out.replace(/agentis-delegar/gi, 'agentis-delegar (citado)')
  return out.slice(0, max)
}
