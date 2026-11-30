import { AnimatePresence, motion } from 'motion/react'
import { useId, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { DURATION, EASE } from '@/shared/motion'
import { cn } from './cn'
import { CONTROL_CLASS, FieldShell } from './Field'
import { useDraft } from './useDraft'

type Mode = 'edit' | 'split' | 'preview'

const MODES: { id: Mode; label: string }[] = [
  { id: 'edit', label: 'Editar' },
  { id: 'split', label: 'Dividir' },
  { id: 'preview', label: 'Prévia' },
]

export interface MarkdownEditorProps {
  label: string
  value: string
  onCommit: (next: string) => string | null
  placeholder?: string
  hint?: string
  focusSeq?: number
}

export function MarkdownEditor({ label, value, onCommit, placeholder, hint }: MarkdownEditorProps) {
  const id = useId()
  const [mode, setMode] = useState<Mode>('edit')
  const state = useDraft(value, onCommit)
  const tokens = Math.ceil(state.draft.length / 4)

  const modeControl = (
    <div role="group" aria-label="Modo do editor" className="bg-surface-2 flex rounded-md p-0.5">
      {MODES.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={mode === item.id}
          onClick={() => {
            setMode(item.id)
          }}
          className={cn(
            'rounded px-2 py-0.5 text-[11px] font-medium transition-colors duration-(--dur-fast) ease-(--ease)',
            mode === item.id ? 'bg-surface-3 text-text' : 'text-text-3 hover:text-text',
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  )

  return (
    <FieldShell
      label={label}
      htmlFor={id}
      error={state.error}
      {...(hint === undefined ? {} : { hint })}
      aside={modeControl}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={mode}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: DURATION.swap, ease: EASE.standard } }}
          exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
          className={cn('grid gap-2', mode === 'split' ? 'grid-cols-2' : 'grid-cols-1')}
        >
          {mode !== 'preview' && (
            <textarea
              id={id}
              value={state.draft}
              placeholder={placeholder}
              spellCheck={false}
              aria-invalid={state.error !== null}
              aria-describedby={state.error === null ? undefined : `${id}-error`}
              onFocus={state.focus}
              onBlur={state.blur}
              onChange={(event) => {
                state.change(event.target.value)
              }}
              className={cn(
                CONTROL_CLASS,
                'min-h-64 resize-y py-2 font-mono text-xs leading-relaxed',
              )}
            />
          )}
          {mode !== 'edit' && (
            <div
              className={cn(
                'md-preview bg-surface-1 border-border min-h-64 overflow-auto rounded-md border p-3',
              )}
            >
              {state.draft.trim().length === 0 ? (
                <p className="text-text-3 text-xs">Nada para mostrar ainda.</p>
              ) : (
                <Markdown remarkPlugins={[remarkGfm]}>{state.draft}</Markdown>
              )}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
      <p className="text-text-3 tabular font-mono text-[11px]">
        {state.draft.length.toLocaleString('pt-BR')} caracteres · ~{tokens.toLocaleString('pt-BR')}{' '}
        tokens
      </p>
    </FieldShell>
  )
}
