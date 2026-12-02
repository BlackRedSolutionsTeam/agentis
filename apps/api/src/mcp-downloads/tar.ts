export interface TarEntry {
  path: string
  content: string
  mode: number
}

const BLOCK = 512
const NAME_BYTES = 100
const PREFIX_BYTES = 155
const encoder = new TextEncoder()

function writeText(header: Uint8Array, offset: number, length: number, text: string): void {
  const bytes = encoder.encode(text)
  if (bytes.length > length) throw new Error(`Campo do tar longo demais: ${text}`)
  header.set(bytes, offset)
}

function writeOctal(header: Uint8Array, offset: number, length: number, value: number): void {
  writeText(header, offset, length, `${value.toString(8).padStart(length - 1, '0')}\0`)
}

function splitPath(path: string): { name: string; prefix: string } {
  if (encoder.encode(path).length <= NAME_BYTES) return { name: path, prefix: '' }
  const parts = path.split('/')
  for (let cut = 1; cut < parts.length; cut += 1) {
    const prefix = parts.slice(0, cut).join('/')
    const name = parts.slice(cut).join('/')
    if (
      encoder.encode(prefix).length <= PREFIX_BYTES &&
      encoder.encode(name).length <= NAME_BYTES
    ) {
      return { name, prefix }
    }
  }
  throw new Error(`Caminho longo demais para o tar: ${path}`)
}

function header(path: string, size: number, mode: number, mtime: number): Uint8Array {
  const block = new Uint8Array(BLOCK)
  const { name, prefix } = splitPath(path)
  writeText(block, 0, NAME_BYTES, name)
  writeOctal(block, 100, 8, mode)
  writeOctal(block, 108, 8, 0)
  writeOctal(block, 116, 8, 0)
  writeOctal(block, 124, 12, size)
  writeOctal(block, 136, 12, mtime)
  block.fill(0x20, 148, 156)
  writeText(block, 156, 1, '0')
  writeText(block, 257, 6, 'ustar\0')
  writeText(block, 263, 2, '00')
  writeText(block, 345, PREFIX_BYTES, prefix)
  const checksum = block.reduce((sum, byte) => sum + byte, 0)
  writeText(block, 148, 8, `${checksum.toString(8).padStart(6, '0')}\0 `)
  return block
}

function padded(size: number): number {
  return Math.ceil(size / BLOCK) * BLOCK
}

export function buildTar(
  entries: readonly TarEntry[],
  mtime = Math.floor(Date.now() / 1000),
): Uint8Array {
  const parts = entries.map((entry) => {
    const body = encoder.encode(entry.content)
    return { head: header(entry.path, body.length, entry.mode, mtime), body }
  })
  const total = parts.reduce((sum, part) => sum + BLOCK + padded(part.body.length), 0) + BLOCK * 2
  const tar = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    tar.set(part.head, offset)
    offset += BLOCK
    tar.set(part.body, offset)
    offset += padded(part.body.length)
  }
  return tar
}
