import { Pencil } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { LIMITS } from '@agentis/core'
import { useWorkspaceStore } from '@/features/workspace'
import { cn } from '@/shared/ui/cn'

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

const TEXT = 'font-display text-[15px] font-semibold tracking-tight'

export function WorkflowName() {
  const name = useWorkspaceStore((state) => state.workspace?.name ?? '')
  const updateWorkspace = useWorkspaceStore((state) => state.updateWorkspace)
  const readOnly = useWorkspaceStore((state) => state.readOnly)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(name)
  const [error, setError] = useState<string | null>(null)
  const [shakeKey, setShakeKey] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!editing) return
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [editing])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== 'F2' || readOnly || isTyping(event.target)) return
      event.preventDefault()
      setDraft(name)
      setEditing(true)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [name, readOnly])

  function start(): void {
    setDraft(name)
    setError(null)
    setEditing(true)
  }

  function commit(fromBlur = false): void {
    const next = draft.trim()
    if (next === name) {
      setEditing(false)
      return
    }
    const result = updateWorkspace({ name: next })
    if (!result.ok) {
      if (fromBlur) {
        cancel()
        return
      }
      setError(result.error.message)
      setShakeKey((value) => value + 1)
      inputRef.current?.focus()
      return
    }
    setError(null)
    setEditing(false)
  }

  function cancel(): void {
    setError(null)
    setEditing(false)
  }

  return (
    <div className="relative max-w-[min(320px,40vw)] min-w-0 shrink">
      <div
        className={cn(
          'group relative grid h-8 w-full grid-cols-[minmax(0,1fr)] items-center rounded-md md:min-w-30',
          editing ? 'ring-agent/60 bg-surface-2 ring-1' : 'hover:bg-surface-3',
          'transition duration-(--dur-fast) ease-(--ease)',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(TEXT, 'invisible col-start-1 row-start-1 truncate px-2 whitespace-pre')}
        >
          {editing ? draft || ' ' : name}
        </span>
        {readOnly ? (
          <span title={name} className={cn(TEXT, 'col-start-1 row-start-1 min-w-0 truncate px-2')}>
            {name}
          </span>
        ) : editing ? (
          <input
            ref={inputRef}
            key={shakeKey}
            value={draft}
            maxLength={LIMITS.name}
            aria-label="Nome do workflow"
            aria-invalid={error !== null}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setDraft(event.target.value)
            }}
            onBlur={() => {
              commit(true)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                commit()
              } else if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                cancel()
              }
            }}
            className={cn(
              TEXT,
              'col-start-1 row-start-1 w-full min-w-0 bg-transparent px-2 outline-none',
              error !== null && 'shake',
            )}
          />
        ) : (
          <button
            type="button"
            onClick={start}
            onDoubleClick={start}
            title="Renomear (F2)"
            className={cn(
              TEXT,
              'col-start-1 row-start-1 flex min-w-0 items-center gap-1.5 px-2 text-left',
            )}
          >
            <span className="truncate">{name}</span>
            <Pencil
              size={12}
              aria-hidden="true"
              className="text-text-3 shrink-0 opacity-0 transition-opacity duration-(--dur-fast) group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
            />
          </button>
        )}
      </div>
      {error !== null && (
        <p
          role="alert"
          className="bg-surface-2 text-err shadow-float absolute top-full left-0 z-10 mt-1 rounded-md px-2 py-1 text-[11px] whitespace-nowrap"
        >
          {error}
        </p>
      )}
    </div>
  )
}
