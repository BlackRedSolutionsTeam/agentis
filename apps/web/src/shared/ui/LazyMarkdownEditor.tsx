import { lazy, Suspense } from 'react'
import type { MarkdownEditorProps } from './MarkdownEditor'

const MarkdownEditor = lazy(() =>
  import('./MarkdownEditor').then((module) => ({ default: module.MarkdownEditor })),
)

export function LazyMarkdownEditor(props: MarkdownEditorProps) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-1.5" aria-busy="true">
          <span className="text-text-2 text-xs font-medium">{props.label}</span>
          <div className="bg-surface-2 border-border h-60 rounded-md border" />
        </div>
      }
    >
      <div className="lazy-fade-in">
        <MarkdownEditor {...props} />
      </div>
    </Suspense>
  )
}
