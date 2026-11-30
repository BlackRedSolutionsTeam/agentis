import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { useId, useState } from 'react'
import { DURATION, EASE, SPRING } from '@/shared/motion'
import { CONTROL_CLASS, FieldShell } from '@/shared/ui/Field'
import { cn } from '@/shared/ui/cn'
import { appendTool, isAddToolKey } from './toolsRules'

const SUGGESTIONS = ['Read', 'Write', 'Edit', 'Bash', 'Grep', 'Glob', 'WebFetch'] as const

interface ToolsInputProps {
  tools: readonly string[]
  onChange: (tools: string[]) => string | null
}

export function ToolsInput({ tools, onChange }: ToolsInputProps) {
  const id = useId()
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  function apply(next: string[]): boolean {
    const failure = onChange(next)
    setError(failure)
    return failure === null
  }

  function add(raw: string): void {
    const next = appendTool(tools, raw)
    if (next === null) {
      setText('')
      return
    }
    if (apply(next)) setText('')
  }

  return (
    <FieldShell
      label="Ferramentas permitidas"
      htmlFor={id}
      error={error}
      hint="Vazio significa que o agente herda todas as ferramentas. Só o Claude Code usa esta lista."
    >
      <div className="flex flex-wrap gap-1.5" aria-live="polite">
        <AnimatePresence initial={false} mode="popLayout">
          {tools.map((tool) => (
            <motion.span
              key={tool}
              layout
              transition={SPRING.soft}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{
                opacity: 0,
                scale: 0.9,
                transition: { duration: DURATION.fast, ease: EASE.exit },
              }}
              className="bg-surface-2 border-border inline-flex h-7 items-center gap-1 rounded-full border pr-1 pl-2.5 font-mono text-xs"
            >
              {tool}
              <button
                type="button"
                aria-label={`Remover ${tool}`}
                onClick={() => {
                  apply(tools.filter((item) => item !== tool))
                }}
                className="text-text-3 hover:text-err grid size-5 place-items-center rounded-full transition-colors duration-(--dur-fast)"
              >
                <X size={12} aria-hidden="true" />
              </button>
            </motion.span>
          ))}
        </AnimatePresence>
      </div>
      <input
        id={id}
        value={text}
        placeholder="Digite e tecle Enter"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={error !== null}
        onChange={(event) => {
          setText(event.target.value)
        }}
        onKeyDown={(event) => {
          if (isAddToolKey(event.key)) {
            event.preventDefault()
            add(text)
          }
        }}
        onBlur={() => {
          add(text)
        }}
        className={cn(CONTROL_CLASS, 'h-8 font-mono text-xs')}
      />
      <div className="flex flex-wrap gap-1.5">
        {SUGGESTIONS.filter((item) => !tools.includes(item)).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => {
              add(item)
            }}
            className="text-text-3 border-border hover:border-border-strong hover:text-text rounded-full border border-dashed px-2 py-0.5 font-mono text-[11px] transition-colors duration-(--dur-fast)"
          >
            + {item}
          </button>
        ))}
      </div>
    </FieldShell>
  )
}
