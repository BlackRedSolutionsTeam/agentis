import type { ExportFile } from '../types'
import { byteLength } from './text'

export interface FileTreeNode {
  name: string
  path: string
  kind: 'directory' | 'file'
  bytes: number
  children: FileTreeNode[]
}

function compareNodes(a: FileTreeNode, b: FileTreeNode): number {
  if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1
  if (a.name === b.name) return 0
  return a.name < b.name ? -1 : 1
}

function findOrCreateDirectory(siblings: FileTreeNode[], name: string, path: string): FileTreeNode {
  const existing = siblings.find((node) => node.kind === 'directory' && node.name === name)
  if (existing) return existing
  const created: FileTreeNode = { name, path, kind: 'directory', bytes: 0, children: [] }
  siblings.push(created)
  return created
}

function insertFile(roots: FileTreeNode[], file: ExportFile): void {
  const segments = file.path.split('/')
  const fileName = segments.pop() ?? file.path
  const size = byteLength(file.content)
  let siblings = roots
  const walked: string[] = []
  for (const segment of segments) {
    walked.push(segment)
    const directory = findOrCreateDirectory(siblings, segment, walked.join('/'))
    directory.bytes += size
    siblings = directory.children
  }
  siblings.push({ name: fileName, path: file.path, kind: 'file', bytes: size, children: [] })
}

function sortTree(nodes: FileTreeNode[]): FileTreeNode[] {
  nodes.sort(compareNodes)
  for (const node of nodes) sortTree(node.children)
  return nodes
}

export function buildFileTreePreview(files: readonly ExportFile[]): FileTreeNode[] {
  const roots: FileTreeNode[] = []
  for (const file of files) insertFile(roots, file)
  return sortTree(roots)
}

function formatNodes(nodes: readonly FileTreeNode[], prefix: string): string[] {
  return nodes.flatMap((node, index) => {
    const last = index === nodes.length - 1
    const label = node.kind === 'directory' ? `${node.name}/` : node.name
    const line = `${prefix}${last ? '└── ' : '├── '}${label}`
    return [line, ...formatNodes(node.children, `${prefix}${last ? '    ' : '│   '}`)]
  })
}

export function formatFileTree(nodes: readonly FileTreeNode[]): string {
  return formatNodes(nodes, '').join('\n')
}
