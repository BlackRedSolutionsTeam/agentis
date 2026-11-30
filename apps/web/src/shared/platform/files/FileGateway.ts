export interface FileFilter {
  name: string
  extensions: string[]
}

export type SaveResult = { status: 'saved'; location: string } | { status: 'cancelled' }

export interface OpenedFile {
  name: string
  text: string
  byteLength: number
}

export interface SaveFileInput {
  suggestedName: string
  data: Uint8Array | string
  filters: FileFilter[]
}

export interface OpenTextFileInput {
  filters: FileFilter[]
  maxBytes: number
}

export interface FileGateway {
  saveFile(input: SaveFileInput): Promise<SaveResult>
  openTextFile(input: OpenTextFileInput): Promise<OpenedFile | null>
}
