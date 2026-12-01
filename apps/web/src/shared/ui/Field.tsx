import { AnimatePresence, motion } from 'motion/react'
import { CircleAlert } from 'lucide-react'
import { useEffect, useId, type ReactNode } from 'react'
import { DURATION, EASE } from '@/shared/motion'
import { cn } from './cn'
import { useDraft } from './useDraft'

interface FieldShellProps {
  label: string
  htmlFor: string
  error?: string | null
  hint?: string
  children: ReactNode
  aside?: ReactNode
}

export function FieldShell({ label, htmlFor, error, hint, children, aside }: FieldShellProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={htmlFor} className="text-text-2 text-xs font-medium">
          {label}
        </label>
        {aside}
      </div>
      {children}
      <AnimatePresence initial={false}>
        {error !== null && error !== undefined && (
          <motion.p
            key="error"
            id={`${htmlFor}-error`}
            role="alert"
            initial={{ opacity: 0, x: 4 }}
            animate={{
              opacity: 1,
              x: 0,
              transition: { duration: DURATION.base, ease: EASE.standard },
            }}
            exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
            className="text-err flex items-start gap-1.5 text-xs"
          >
            <CircleAlert size={14} className="mt-px shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </motion.p>
        )}
      </AnimatePresence>
      {hint !== undefined && (error === null || error === undefined) && (
        <p id={`${htmlFor}-hint`} className="text-text-3 text-xs">
          {hint}
        </p>
      )}
    </div>
  )
}

export const CONTROL_CLASS =
  'bg-surface-2 border-border text-text placeholder:text-text-3 w-full rounded-md border px-2.5 text-[13px] transition duration-(--dur-fast) ease-(--ease) hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-[invalid=true]:border-err'

interface DraftFieldProps {
  label: string
  value: string
  onCommit: (next: string) => string | null
  onBlur?: () => void
  placeholder?: string
  hint?: string
  mono?: boolean
  multiline?: boolean
  list?: string
  maxLength?: number
  focusSeq?: number
  aside?: ReactNode
  rows?: number
}

export function DraftField({
  label,
  value,
  onCommit,
  onBlur,
  placeholder,
  hint,
  mono = false,
  multiline = false,
  list,
  maxLength,
  focusSeq = 0,
  aside,
  rows = 3,
}: DraftFieldProps) {
  const id = useId()
  const state = useDraft(value, onCommit)

  useEffect(() => {
    if (focusSeq === 0) return
    const element = document.getElementById(id)
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      element.focus({ preventScroll: true })
      element.select()
    }
  }, [focusSeq, id])

  const describedBy =
    state.error === null ? (hint === undefined ? undefined : `${id}-hint`) : `${id}-error`
  const shared = {
    id,
    value: state.draft,
    placeholder,
    maxLength,
    'aria-invalid': state.error !== null,
    'aria-describedby': describedBy,
    onFocus: state.focus,
    onBlur: () => {
      state.blur()
      onBlur?.()
    },
  }

  return (
    <FieldShell
      label={label}
      htmlFor={id}
      error={state.error}
      {...(hint === undefined ? {} : { hint })}
      aside={aside}
    >
      {multiline ? (
        <textarea
          {...shared}
          rows={rows}
          onChange={(event) => {
            state.change(event.target.value)
          }}
          className={cn(CONTROL_CLASS, 'resize-none py-2', mono && 'font-mono text-xs')}
        />
      ) : (
        <input
          {...shared}
          list={list}
          type="text"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            state.change(event.target.value)
          }}
          className={cn(CONTROL_CLASS, 'h-8', mono && 'font-mono text-xs')}
        />
      )}
    </FieldShell>
  )
}
