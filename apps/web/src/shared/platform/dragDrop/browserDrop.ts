import {
  hasAcceptedExtension,
  type FileDropAdapter,
  type FileDropHandlers,
  type FileDropOptions,
} from './FileDropAdapter'

function carriesFiles(event: DragEvent): boolean {
  return event.dataTransfer?.types.includes('Files') === true
}

async function readDropped(
  files: readonly File[],
  handlers: FileDropHandlers,
  options: FileDropOptions,
): Promise<void> {
  const accepted = files.find((file) => hasAcceptedExtension(file.name, options.extensions))
  if (accepted === undefined) {
    handlers.onDrop({ kind: 'rejected', names: files.map((file) => file.name) })
    return
  }
  try {
    const text = accepted.size > options.maxBytes ? '' : await accepted.text()
    handlers.onDrop({
      kind: 'file',
      file: { name: accepted.name, text, byteLength: accepted.size },
    })
  } catch {
    handlers.onError('Não foi possível ler o arquivo solto.')
  }
}

export function createBrowserDrop(): FileDropAdapter {
  return {
    subscribe: (handlers, options) => {
      let depth = 0
      function enter(event: DragEvent): void {
        if (!carriesFiles(event)) return
        depth += 1
        if (depth === 1) handlers.onEnter(null)
      }
      function over(event: DragEvent): void {
        if (carriesFiles(event)) event.preventDefault()
      }
      function leave(event: DragEvent): void {
        if (!carriesFiles(event)) return
        depth = Math.max(0, depth - 1)
        if (depth === 0) handlers.onLeave()
      }
      function drop(event: DragEvent): void {
        if (!carriesFiles(event)) return
        event.preventDefault()
        depth = 0
        handlers.onLeave()
        const files = [...(event.dataTransfer?.files ?? [])]
        if (files.length > 0) void readDropped(files, handlers, options)
      }
      window.addEventListener('dragenter', enter)
      window.addEventListener('dragover', over)
      window.addEventListener('dragleave', leave)
      window.addEventListener('drop', drop)
      return () => {
        window.removeEventListener('dragenter', enter)
        window.removeEventListener('dragover', over)
        window.removeEventListener('dragleave', leave)
        window.removeEventListener('drop', drop)
      }
    },
  }
}
