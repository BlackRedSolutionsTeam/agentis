import { spawnSync } from 'node:child_process'

const BASE_ARGS = ['--no-optional-locks']

export function runGit(root, args, options = {}) {
  const result = spawnSync('git', [...BASE_ARGS, '-C', root, ...args], {
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
    maxBuffer: 512 * 1024 * 1024,
    timeout: options.timeout ?? 20000,
    input: options.input,
  })
  return {
    ok: result.status === 0,
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    error: result.error,
  }
}

export function gitTopLevel(cwd) {
  const result = spawnSync('git', [...BASE_ARGS, '-C', cwd, 'rev-parse', '--show-toplevel'], {
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
    timeout: 10000,
  })
  if (result.status !== 0) return null
  const top = result.stdout.trim()
  return top === '' ? null : top
}

export function isGitRepo(root) {
  const result = runGit(root, ['rev-parse', '--is-inside-work-tree'])
  return result.ok && result.stdout.trim() === 'true'
}

export function gitHead(root) {
  const result = runGit(root, ['rev-parse', 'HEAD'])
  return result.ok ? result.stdout.trim() : null
}

function gitPrefix(root) {
  const result = runGit(root, ['rev-parse', '--show-prefix'])
  return result.ok ? result.stdout.trim() : ''
}

function stateOf(x, y) {
  if (x === '?' && y === '?') return '??'
  if (x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D')) return 'U'
  if (x === 'R' || y === 'R' || x === 'C' || y === 'C') return 'R'
  if (x === 'D' || y === 'D') return 'D'
  if (x === 'A') return 'A'
  return 'M'
}

export function gitStatus(root, pathspecs = []) {
  const specs = pathspecs.length > 0 ? pathspecs : ['.']
  const result = runGit(root, [
    'status',
    '--porcelain=v1',
    '-z',
    '--untracked-files=all',
    '--',
    ...specs,
  ])
  if (!result.ok) return null
  const prefix = gitPrefix(root)
  const strip = (name) =>
    prefix !== '' && name.startsWith(prefix) ? name.slice(prefix.length) : name
  const tokens = result.stdout.split('\0')
  const entries = []
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (!token || token.length < 4) continue
    const x = token[0]
    const y = token[1]
    const name = strip(token.slice(3))
    if (x === 'R' || x === 'C' || y === 'R' || y === 'C') {
      const origin = tokens[index + 1] ?? ''
      index += 1
      entries.push({ caminho: name, estado: 'R' })
      if (origin !== '') entries.push({ caminho: strip(origin), estado: 'D' })
      continue
    }
    entries.push({ caminho: name, estado: stateOf(x, y) })
  }
  return entries
}

export function gitDiff(root, caminho) {
  const result = runGit(root, ['diff', '--', caminho])
  return result.ok ? result.stdout : ''
}

export function gitDiffStat(root, caminho) {
  const result = runGit(root, ['diff', '--stat', '--', caminho])
  return result.ok ? result.stdout.trim() : ''
}

export function gitTracked(root, caminho) {
  return runGit(root, ['ls-files', '--error-unmatch', '--', caminho]).ok
}
