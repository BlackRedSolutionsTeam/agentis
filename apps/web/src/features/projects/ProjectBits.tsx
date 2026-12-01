import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useId, useRef, useState } from 'react'
import { AGENT_COLORS, LIMITS, type AgentColor } from '@agentis/core'
import { SPRING } from '@/shared/motion'
import { AGENT_COLOR_HEX, AGENT_COLOR_LABEL } from '@/shared/ui/agentVisuals'
import { cn } from '@/shared/ui/cn'

export function ProjectDot({ color, className }: { color: AgentColor | null; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block size-2.5 shrink-0 rounded-full transition-colors duration-(--dur)',
        color === null && 'border-text-3 border border-dashed',
        className,
      )}
      style={color === null ? undefined : { background: AGENT_COLOR_HEX[color] }}
    />
  )
}

export function AnimatedCount({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn('tabular relative inline-flex overflow-hidden', className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0, transition: SPRING.snappy }}
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
          className="inline-block"
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

interface SwatchesProps {
  value: AgentColor
  onChange: (color: AgentColor) => void
  label?: string
  size?: 'sm' | 'md'
}

export function ProjectSwatches({ value, onChange, label = 'Cor', size = 'md' }: SwatchesProps) {
  const group = useId()
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('flex flex-wrap', size === 'md' ? 'gap-2' : 'gap-1')}
    >
      {AGENT_COLORS.map((color) => {
        const checked = color === value
        return (
          <button
            key={color}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={AGENT_COLOR_LABEL[color]}
            title={AGENT_COLOR_LABEL[color]}
            onClick={() => {
              onChange(color)
            }}
            className={cn(
              'relative grid place-items-center rounded-full transition-transform duration-(--dur-fast) ease-(--ease) hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus pointer-coarse:size-11',
              size === 'md' ? 'size-8' : 'size-7',
            )}
          >
            {checked && (
              <motion.span
                layoutId={`${group}-ring`}
                transition={SPRING.soft}
                className="absolute inset-0 rounded-full border-2"
                style={{ borderColor: AGENT_COLOR_HEX[color] }}
              />
            )}
            <span
              aria-hidden="true"
              className={cn('rounded-full', size === 'md' ? 'size-5' : 'size-4')}
              style={{ background: AGENT_COLOR_HEX[color] }}
            />
          </button>
        )
      })}
    </div>
  )
}

interface RenameInputProps {
  name: string
  onCommit: (name: string) => void
  onCancel: () => void
  className?: string
}

export function ProjectRenameInput({ name, onCommit, onCancel, className }: RenameInputProps) {
  const [draft, setDraft] = useState(name)
  const [error, setError] = useState<string | null>(null)
  const [shake, setShake] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  function commit(fromBlur: boolean): void {
    const next = draft.trim()
    if (next === name) {
      onCancel()
      return
    }
    if (next === '' || next.length > LIMITS.name) {
      if (fromBlur) {
        onCancel()
        return
      }
      setError(next === '' ? 'Informe um nome.' : `Use até ${LIMITS.name} caracteres.`)
      setShake((value) => value + 1)
      return
    }
    onCommit(next)
  }

  return (
    <span className="relative block min-w-0 flex-1">
      <input
        ref={inputRef}
        key={shake}
        value={draft}
        maxLength={LIMITS.name + 20}
        aria-label="Novo nome do projeto"
        aria-invalid={error !== null}
        autoComplete="off"
        spellCheck={false}
        onClick={(event) => {
          event.stopPropagation()
        }}
        onChange={(event) => {
          setDraft(event.target.value)
          if (error !== null) setError(null)
        }}
        onBlur={() => {
          commit(true)
        }}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === 'Enter') {
            event.preventDefault()
            commit(false)
          } else if (event.key === 'Escape') {
            event.preventDefault()
            onCancel()
          }
        }}
        className={cn(
          'ring-agent/60 bg-surface-2 h-7 w-full min-w-0 rounded-sm px-1.5 text-[13px] ring-1 outline-none',
          error !== null && 'shake ring-err/70',
          className,
        )}
      />
      {error !== null && (
        <span
          role="alert"
          className="bg-surface-2 text-err shadow-float absolute top-full left-0 z-10 mt-1 rounded-md px-2 py-1 text-[11px] whitespace-nowrap"
        >
          {error}
        </span>
      )}
    </span>
  )
}
