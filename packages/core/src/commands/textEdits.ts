import { err, ok, type Result } from '../result'

export interface TextEdit {
  oldText: string
  newText: string
}

export interface TextEditFailure {
  code: 'edit-not-found' | 'edit-ambiguous'
  message: string
}

const PREVIEW_CHARS = 60

function preview(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > PREVIEW_CHARS ? `${flat.slice(0, PREVIEW_CHARS)}…` : flat
}

export function countOccurrences(text: string, search: string): number {
  if (search === '') return 0
  let total = 0
  let from = text.indexOf(search)
  while (from !== -1) {
    total += 1
    from = text.indexOf(search, from + search.length)
  }
  return total
}

export function replaceOnce(
  text: string,
  edit: TextEdit,
  where: string,
): Result<string, TextEditFailure> {
  const total = countOccurrences(text, edit.oldText)
  if (total === 0) {
    return err({
      code: 'edit-not-found',
      message: `"oldText" was not found in ${where} ("${preview(edit.oldText)}"). Read it again and copy the exact text, spaces and line breaks included.`,
    })
  }
  if (total > 1) {
    return err({
      code: 'edit-ambiguous',
      message: `"oldText" occurs ${total} times in ${where} ("${preview(edit.oldText)}"). Include more surrounding text so it occurs exactly once.`,
    })
  }
  const index = text.indexOf(edit.oldText)
  return ok(`${text.slice(0, index)}${edit.newText}${text.slice(index + edit.oldText.length)}`)
}
