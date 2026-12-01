import { recordTrust } from './integrity.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { fail, write, writeJson } from './output.mjs'
import { layoutOf, ensureDir, TOOLS } from './root.mjs'
import { gitTracked, isGitRepo } from './git.mjs'

export const MARKER = '.agentis/bin/agentis.mjs'
export const SERVER_KEY = 'agentis-bus'
export const TOML_BEGIN = '# agentis:begin'
export const TOML_END = '# agentis:end'
const ALLOW_PREFIXES = ['mcp__agentis-bus__', 'Bash(node .agentis/bin/agentis.mjs']

const TARGETS = {
  claude: [
    { target: '.claude/settings.local.json', template: 'claude/settings.json', kind: 'json' },
    { target: '.mcp.json', template: 'claude/mcp.json', kind: 'json' },
  ],
  codex: [
    { target: '.codex/config.toml', template: 'codex/config.toml', kind: 'toml' },
    { target: '.codex/hooks.json', template: 'codex/hooks.json', kind: 'json' },
  ],
  cursor: [
    { target: '.cursor/mcp.json', template: 'cursor/mcp.json', kind: 'json' },
    { target: '.cursor/hooks.json', template: 'cursor/hooks.json', kind: 'json' },
  ],
  gemini: [{ target: '.gemini/settings.json', template: 'gemini/settings.json', kind: 'json' }],
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}

function commandsOf(item) {
  if (isObject(item) && typeof item.command === 'string') return [item.command]
  if (isObject(item) && Array.isArray(item.hooks)) {
    return item.hooks.map((hook) => hook?.command).filter((cmd) => typeof cmd === 'string')
  }
  return []
}

function isAgentisItem(item) {
  return commandsOf(item).some((cmd) => cmd.includes(MARKER))
}

export function mergeJsonConfig(existing, template) {
  const result = structuredClone(existing)
  for (const [key, value] of Object.entries(template)) {
    if (key === 'permissions' && isObject(value)) {
      result.permissions ??= {}
      for (const list of ['allow', 'deny']) {
        if (!Array.isArray(value[list])) continue
        const current = Array.isArray(result.permissions[list]) ? result.permissions[list] : []
        for (const entry of value[list]) if (!current.includes(entry)) current.push(entry)
        result.permissions[list] = current
      }
    } else if (key === 'env' && isObject(value)) {
      result.env ??= {}
      for (const [name, text] of Object.entries(value))
        if (!(name in result.env)) result.env[name] = text
    } else if (key === 'hooks' && isObject(value)) {
      result.hooks ??= {}
      for (const [event, items] of Object.entries(value)) {
        const current = Array.isArray(result.hooks[event]) ? result.hooks[event] : []
        for (const item of items) {
          const mine = commandsOf(item)
          const present = current.some((old) => commandsOf(old).some((cmd) => mine.includes(cmd)))
          if (!present) current.push(item)
        }
        result.hooks[event] = current
      }
    } else if (key === 'mcpServers' && isObject(value)) {
      result.mcpServers ??= {}
      for (const [name, server] of Object.entries(value)) {
        if (name in result.mcpServers && !sameJson(result.mcpServers[name], server)) {
          fail(
            2,
            `O servidor MCP ${name} já existe com outro conteúdo; resolva à mão antes de instalar.`,
          )
        }
        result.mcpServers[name] = server
      }
    } else if (key === 'version' && !('version' in result)) {
      result.version = value
    }
  }
  return result
}

function prune(object, key) {
  const value = object[key]
  if (Array.isArray(value) && value.length === 0) delete object[key]
  else if (isObject(value) && Object.keys(value).length === 0) delete object[key]
}

export function removeJsonConfig(existing, template) {
  const result = structuredClone(existing)
  const denyOwned = template?.permissions?.deny ?? []
  if (isObject(result.permissions)) {
    for (const list of ['allow', 'deny']) {
      if (!Array.isArray(result.permissions[list])) continue
      result.permissions[list] = result.permissions[list].filter(
        (entry) =>
          !(
            typeof entry === 'string' && ALLOW_PREFIXES.some((prefix) => entry.startsWith(prefix))
          ) && !(list === 'deny' && denyOwned.includes(entry)),
      )
      prune(result.permissions, list)
    }
    prune(result, 'permissions')
  }
  if (isObject(result.env) && isObject(template?.env)) {
    for (const [name, text] of Object.entries(template.env))
      if (result.env[name] === text) delete result.env[name]
    prune(result, 'env')
  }
  if (isObject(result.hooks)) {
    for (const event of Object.keys(result.hooks)) {
      if (Array.isArray(result.hooks[event])) {
        result.hooks[event] = result.hooks[event].filter((item) => !isAgentisItem(item))
        prune(result.hooks, event)
      }
    }
    prune(result, 'hooks')
  }
  if (isObject(result.mcpServers)) {
    delete result.mcpServers[SERVER_KEY]
    prune(result, 'mcpServers')
  }
  return result
}

export function isEmptyConfig(value) {
  return Object.keys(value).every((key) => key === 'version')
}

export function mergeTomlBlock(text, block) {
  const clean = block.trimEnd()
  const begin = text.indexOf(TOML_BEGIN)
  const end = text.indexOf(TOML_END)
  if (begin !== -1 && end > begin) {
    return `${text.slice(0, begin)}${clean}${text.slice(end + TOML_END.length)}`
  }
  if (/^\s*\[mcp_servers\.agentis-bus\]/m.test(text)) {
    fail(
      2,
      'A tabela [mcp_servers.agentis-bus] já existe fora dos marcadores do Agentis; resolva à mão antes de instalar.',
    )
  }
  const separator = text === '' ? '' : text.endsWith('\n') ? '\n' : '\n\n'
  return `${text}${separator}${clean}\n`
}

export function removeTomlBlock(text) {
  const begin = text.indexOf(TOML_BEGIN)
  const end = text.indexOf(TOML_END)
  if (begin === -1 || end < begin) return text
  const before = text.slice(0, begin).replace(/\n+$/, '\n')
  const after = text.slice(end + TOML_END.length).replace(/^\n/, '')
  const joined = `${before}${after}`
  return joined.trim() === '' ? '' : joined
}

function excludeFile(root) {
  return path.join(root, '.git', 'info', 'exclude')
}

function readLines(file) {
  try {
    return fs.readFileSync(file, 'utf8').split('\n')
  } catch {
    return []
  }
}

function addExclude(root, relative) {
  if (!isGitRepo(root)) return
  const file = excludeFile(root)
  const lines = readLines(file)
  if (lines.includes(relative)) return
  ensureDir(path.dirname(file))
  const text = lines.join('\n')
  fs.writeFileSync(file, `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${relative}\n`)
}

function removeExclude(root, relative) {
  const file = excludeFile(root)
  const lines = readLines(file)
  if (!lines.includes(relative)) return
  fs.writeFileSync(file, lines.filter((line) => line !== relative).join('\n'))
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

function parseJsonFile(text, target) {
  try {
    const value = JSON.parse(text)
    if (!isObject(value)) throw new Error('esperava um objeto')
    return value
  } catch (error) {
    return fail(2, `${target} não é um JSON válido (${error.message}); corrija antes de instalar.`)
  }
}

function backupOf(layout, root, target, backupDir) {
  const destination = path.join(layout.backup, backupDir, target)
  ensureDir(path.dirname(destination))
  fs.copyFileSync(path.join(root, target), destination)
}

export function applyInstall(root, tool, options = {}) {
  const layout = layoutOf(root)
  const log = options.log ?? (() => undefined)
  const backupDir = stamp()
  let changed = 0
  for (const entry of TARGETS[tool]) {
    const templateFile = path.join(layout.config, entry.template)
    if (!fs.existsSync(templateFile)) continue
    const templateText = fs.readFileSync(templateFile, 'utf8')
    const absolute = path.join(root, entry.target)
    const exists = fs.existsSync(absolute)
    const current = exists ? fs.readFileSync(absolute, 'utf8') : ''
    let next
    if (entry.kind === 'toml') {
      next = options.desinstalar ? removeTomlBlock(current) : mergeTomlBlock(current, templateText)
    } else {
      const template = parseJsonFile(templateText, entry.template)
      const base = exists ? parseJsonFile(current, entry.target) : {}
      const merged = options.desinstalar
        ? removeJsonConfig(base, template)
        : mergeJsonConfig(base, template)
      next =
        options.desinstalar && isEmptyConfig(merged) ? '' : `${JSON.stringify(merged, null, 2)}\n`
    }
    if (next === current) continue
    changed += 1
    const created = readLines(excludeFile(root)).includes(entry.target)
    if (options.simular) {
      log(`[simulação] ${options.desinstalar ? 'removeria de' : 'gravaria em'} ${entry.target}`)
      continue
    }
    if (exists && !options.desinstalar) {
      backupOf(layout, root, entry.target, backupDir)
      if (isGitRepo(root) && gitTracked(root, entry.target)) {
        log(`Aviso: ${entry.target} é versionado; a mudança aparece no git.`)
      }
    }
    if (options.desinstalar) {
      if (next === '' && created) {
        fs.rmSync(absolute, { force: true })
        removeExclude(root, entry.target)
        log(`Removi ${entry.target}.`)
        continue
      }
      if (exists) backupOf(layout, root, entry.target, backupDir)
    }
    ensureDir(path.dirname(absolute))
    fs.writeFileSync(absolute, next)
    if (!exists) addExclude(root, entry.target)
    log(`${options.desinstalar ? 'Atualizei' : 'Gravei'} ${entry.target}.`)
  }
  return changed
}

function refuseInsideAgent(env) {
  for (const name of ['AGENTIS_SESSION', 'CLAUDECODE', 'CODEX_SANDBOX']) {
    if (env[name] !== undefined && env[name] !== '') {
      fail(
        2,
        `Este comando não roda dentro de uma sessão de agente (${name} definida). Rode num terminal seu.`,
      )
    }
  }
}

export function runInstall(base, uninstall, flags) {
  refuseInsideAgent(base.env)
  if (!(process.stdin.isTTY && process.stdout.isTTY)) {
    fail(2, 'Este comando exige um terminal interativo (stdin e stdout).')
  }
  if (!uninstall && !flags.simular) recordTrust(base.root)
  const wanted = flags.ferramenta ?? 'todas'
  if (wanted !== 'todas' && !TOOLS.includes(wanted)) fail(2, `Ferramenta desconhecida: ${wanted}`)
  const tools =
    wanted === 'todas' ? TOOLS.filter((tool) => base.config.destinos.includes(tool)) : [wanted]
  const lines = []
  let changed = 0
  for (const tool of tools) {
    changed += applyInstall(base.root, tool, {
      simular: flags.simular === true,
      desinstalar: uninstall,
      log: (line) => lines.push(line),
    })
  }
  if (flags.json) writeJson({ alterados: changed, linhas: lines })
  else
    write(
      [...lines, changed === 0 ? 'Nada a mudar.' : `${changed} arquivo(s) tratado(s).`].join('\n'),
    )
  return 0
}
