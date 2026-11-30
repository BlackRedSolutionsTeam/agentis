export interface DroppedFile {
  name: string
  text: string
  byteLength: number
}

export type DropResult = { kind: 'file'; file: DroppedFile } | { kind: 'rejected'; names: string[] }

export interface FileDropHandlers {
  onEnter: (names: readonly string[] | null) => void
  onLeave: () => void
  onDrop: (result: DropResult) => void
  onError: (message: string) => void
}

export interface FileDropOptions {
  extensions: readonly string[]
  maxBytes: number
}

export interface FileDropAdapter {
  subscribe: (handlers: FileDropHandlers, options: FileDropOptions) => () => void
}

export function hasAcceptedExtension(name: string, extensions: readonly string[]): boolean {
  const lower = name.toLowerCase()
  return extensions.some((extension) => lower.endsWith(`.${extension}`))
}
