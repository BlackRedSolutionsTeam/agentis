import { err, ok, type Result } from '../../result'
import type { ExportError, ExportFile } from '../types'

const SAFE_SEGMENT = /^\.?[A-Za-z0-9_][A-Za-z0-9._-]*$/
const MAX_PATH_LENGTH = 300
const MAX_SEGMENTS = 8

export function isSafeExportPath(path: string): boolean {
  if (path.length === 0 || path.length > MAX_PATH_LENGTH) return false
  const segments = path.split('/')
  return (
    segments.length <= MAX_SEGMENTS &&
    segments.every((segment) => SAFE_SEGMENT.test(segment) && !segment.endsWith('.'))
  )
}

export function mergeFiles(files: readonly ExportFile[]): Result<ExportFile[], ExportError> {
  const byPath = new Map<string, ExportFile>()
  for (const file of files) {
    if (!isSafeExportPath(file.path)) {
      return err({
        code: 'unsafe-path',
        message: `Caminho inseguro na exportação: ${file.path}`,
        path: file.path,
      })
    }
    const existing = byPath.get(file.path.toLowerCase())
    if (existing === undefined) {
      byPath.set(file.path.toLowerCase(), file)
    } else if (existing.path !== file.path || existing.content !== file.content) {
      return err({
        code: 'path-conflict',
        message: `Dois conteúdos diferentes disputam o caminho ${file.path}`,
        path: file.path,
      })
    }
  }
  const sorted = [...byPath.values()].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  )
  return ok(sorted)
}
