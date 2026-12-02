import { Copy, Ellipsis, FolderInput, FolderOpen, Globe, Pencil, Trash2 } from 'lucide-react'
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { cn } from '@/shared/ui/cn'
import { Popover } from '@/shared/ui/Popover'

export interface WorkflowMenuHandlers {
  onOpen: () => void
  onRename: () => void
  onDuplicate: () => void
  onMove: () => void
  onShare: () => void
  onDelete: () => void
}

interface WorkflowMenuProps extends WorkflowMenuHandlers {
  name: string
  readOnly?: boolean
  linked?: boolean
}

const OFFLINE_REASON = 'Sem conexão: indisponível agora'
const LINKED_REASON = 'Cópia da comunidade: desvincule para renomear'

const ITEM =
  'flex h-10 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] transition-colors duration-(--dur-fast) ease-(--ease) hover:bg-surface-3 focus-visible:bg-surface-3 pointer-coarse:h-11 disabled:opacity-50'

export function WorkflowMenu({
  name,
  readOnly = false,
  linked = false,
  ...handlers
}: WorkflowMenuProps) {
  const [open, setOpen] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  function close(): void {
    setOpen(false)
    triggerRef.current?.focus()
  }

  function run(action: () => void): void {
    setOpen(false)
    action()
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const items = [
      ...(panelRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? []),
    ]
    const index = items.findIndex((item) => item === document.activeElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    event.preventDefault()
    items[(index + step + items.length) % items.length]?.focus()
  }

  function entry(
    icon: ReactNode,
    label: string,
    action: () => void,
    extra?: string,
    disabled = false,
    reason = OFFLINE_REASON,
  ): ReactNode {
    return (
      <button
        type="button"
        role="menuitem"
        disabled={disabled}
        title={disabled ? reason : undefined}
        onClick={() => {
          run(action)
        }}
        className={cn(ITEM, extra)}
      >
        {icon}
        {label}
      </button>
    )
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setOpen(true)
        else close()
      }}
      align="end"
      panelLabel={`Ações de ${name}`}
      className="w-60"
      trigger={
        <button
          ref={triggerRef}
          type="button"
          aria-label={`Ações de ${name}`}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => {
            setOpen((value) => !value)
          }}
          className="bg-surface-2/90 border-border text-text-2 hover:text-text grid size-8 place-items-center rounded-md border opacity-100 transition duration-(--dur-fast) ease-(--ease) group-hover:opacity-100 pointer-coarse:size-11 pointer-fine:opacity-0 pointer-fine:focus-visible:opacity-100 pointer-fine:group-focus-within:opacity-100"
        >
          <Ellipsis size={16} aria-hidden="true" />
        </button>
      }
    >
      <div ref={panelRef} role="menu" onKeyDown={onKeyDown} className="flex flex-col gap-0.5">
        {entry(<FolderOpen size={15} aria-hidden="true" />, 'Abrir', handlers.onOpen)}
        {entry(
          <Pencil size={15} aria-hidden="true" />,
          'Renomear',
          handlers.onRename,
          undefined,
          readOnly || linked,
          readOnly ? OFFLINE_REASON : LINKED_REASON,
        )}
        {entry(
          <Copy size={15} aria-hidden="true" />,
          'Duplicar',
          handlers.onDuplicate,
          undefined,
          readOnly,
        )}
        {entry(
          <FolderInput size={15} aria-hidden="true" />,
          'Mover para projeto…',
          handlers.onMove,
          undefined,
          readOnly,
        )}
        {entry(
          <Globe size={15} aria-hidden="true" />,
          'Compartilhar na comunidade…',
          handlers.onShare,
          undefined,
          readOnly,
        )}
        <div className="bg-border my-1 h-px" role="separator" />
        {entry(
          <Trash2 size={15} aria-hidden="true" />,
          'Excluir',
          handlers.onDelete,
          'text-err hover:text-err',
          readOnly,
        )}
      </div>
    </Popover>
  )
}
