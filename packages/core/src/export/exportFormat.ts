import { slugify } from '../slug'

const FORBIDDEN_IN_FILE_NAME = /[\\/:*?"<>|]/g
const MAX_BASE_NAME = 80

export function defaultBaseName(workspaceName: string): string {
  return slugify(workspaceName, 'workspace')
}

export function exportFileName(baseName: string, extension: string, fallback: string): string {
  const withoutExtension = baseName.trim().replace(new RegExp(`\\.${extension}$`, 'i'), '')
  const clean = [...withoutExtension]
    .filter((char) => char.charCodeAt(0) >= 32)
    .join('')
    .replace(FORBIDDEN_IN_FILE_NAME, '-')
    .replace(/^[.\s-]+|[.\s]+$/g, '')
    .slice(0, MAX_BASE_NAME)
  return `${clean.length > 0 ? clean : fallback}.${extension}`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`
  return `${(kb / 1024).toFixed(1)} MB`
}

export function fileCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'arquivo' : 'arquivos'}`
}
