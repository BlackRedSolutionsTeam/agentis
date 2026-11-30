import type { FileFilter, FileGateway } from './FileGateway'

export function acceptOf(filters: readonly FileFilter[]): string {
  return filters
    .flatMap((filter) => filter.extensions)
    .map((extension) => `.${extension}`)
    .join(',')
}

function download(name: string, data: Uint8Array | string): void {
  const part = typeof data === 'string' ? data : new Uint8Array(data)
  const url = URL.createObjectURL(new Blob([part]))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 0)
}

export function createBrowserFiles(): FileGateway {
  return {
    saveFile: ({ suggestedName, data }) => {
      download(suggestedName, data)
      return Promise.resolve({ status: 'saved', location: suggestedName })
    },
    openTextFile: ({ filters, maxBytes }) =>
      new Promise((resolve, reject) => {
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = acceptOf(filters)
        input.addEventListener('cancel', () => {
          resolve(null)
        })
        input.addEventListener('change', () => {
          const file = input.files?.[0]
          if (file === undefined) {
            resolve(null)
            return
          }
          if (file.size > maxBytes) {
            resolve({ name: file.name, text: '', byteLength: file.size })
            return
          }
          file.text().then(
            (text) => {
              resolve({ name: file.name, text, byteLength: file.size })
            },
            (cause: unknown) => {
              reject(cause instanceof Error ? cause : new Error(String(cause)))
            },
          )
        })
        input.click()
      }),
  }
}
