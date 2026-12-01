import { PathError, resolveProjectPath } from './paths.mjs'

function patchPaths(text) {
  const found = []
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const match = /^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/.exec(line)
    if (match) found.push(match[1].trim())
  }
  return found
}

export function extractPaths(tool, payload) {
  const input = payload.tool_input ?? {}
  if (tool === 'claude') {
    const file = input.file_path ?? input.notebook_path
    return typeof file === 'string' ? [file] : []
  }
  if (tool === 'codex') {
    const raw = input.command ?? input.patch ?? input.input
    const text = Array.isArray(raw) ? raw.join('\n') : typeof raw === 'string' ? raw : ''
    return patchPaths(text)
  }
  if (tool === 'gemini') {
    const file = input.file_path ?? input.path
    return typeof file === 'string' ? [file] : []
  }
  const candidates = [payload.file_path, input.file_path, input.path, input.target_file]
  const file = candidates.find((value) => typeof value === 'string' && value !== '')
  return file ? [file] : []
}

export function readPaths(tool, payload) {
  const input = payload.tool_input ?? {}
  const direct = extractPaths(tool, payload)
  const many = [input.paths, input.include].find(Array.isArray)
  return [...direct, ...(many ?? []).filter((value) => typeof value === 'string')]
}

export function resolveSome(root, rawPaths, log) {
  const resolved = []
  for (const raw of rawPaths) {
    try {
      resolved.push(resolveProjectPath(root, raw))
    } catch (error) {
      if (!(error instanceof PathError)) throw error
      log(`caminho ignorado (${error.kind}): ${raw}`)
    }
  }
  return resolved
}
