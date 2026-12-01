import { strToU8, zipSync, type Zippable } from 'fflate'
import type { ExportFile } from './types'

const FIXED_MODIFIED_AT = new Date(2000, 0, 1)
const COMPRESSION_LEVEL = 6

export function zipBundle(
  bundle: { files: readonly ExportFile[] },
  rootFolder?: string,
): Uint8Array {
  const prefix = rootFolder === undefined || rootFolder.length === 0 ? '' : `${rootFolder}/`
  const entries: Zippable = {}
  for (const file of bundle.files) {
    entries[`${prefix}${file.path}`] = [
      strToU8(file.content),
      { mtime: FIXED_MODIFIED_AT, level: COMPRESSION_LEVEL },
    ]
  }
  return zipSync(entries)
}
