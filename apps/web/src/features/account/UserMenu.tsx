import { ChevronsUpDown, Keyboard, LayoutGrid, LogOut, Plug, User } from 'lucide-react'
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { authClient } from '@/features/auth'
import { Avatar } from '@/shared/ui/Avatar'
import { cn } from '@/shared/ui/cn'
import { Popover } from '@/shared/ui/Popover'
import { useSignOut } from './useSignOut'

interface UserMenuProps {
  variant: 'chip' | 'avatar'
  side?: 'top' | 'bottom'
  align?: 'start' | 'end'
  onShortcuts?: () => void
  compact?: boolean
}

const ITEM =
  'text-text-2 hover:bg-surface-3 hover:text-text focus-visible:bg-surface-3 flex h-10 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] transition-colors duration-(--dur-fast) ease-(--ease) pointer-coarse:h-11'

export function UserMenu({
  variant,
  side = 'bottom',
  align = 'end',
  onShortcuts,
  compact = false,
}: UserMenuProps) {
  const session = authClient.useSession()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const signOut = useSignOut()
  const user = session.data?.user
  if (user === undefined) return null

  function close(): void {
    setOpen(false)
    triggerRef.current?.focus()
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const items = [...(panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const index = items.findIndex((item) => item === document.activeElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    event.preventDefault()
    items[(index + step + items.length) % items.length]?.focus()
  }

  function entry(icon: ReactNode, label: string, to: string): ReactNode {
    return (
      <Link role="menuitem" to={to} onClick={close} className={ITEM}>
        {icon}
        {label}
      </Link>
    )
  }

  const trigger =
    variant === 'chip' ? (
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((value) => !value)
        }}
        className={cn(
          'hover:bg-surface-3 flex w-full items-center gap-2.5 rounded-lg p-2 text-left transition-colors duration-(--dur-fast) ease-(--ease)',
          compact && 'justify-center p-1.5',
        )}
      >
        <Avatar name={user.name} email={user.email} image={user.image ?? null} size={28} />
        {!compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold">{user.name}</span>
              <span title={user.email} className="text-text-3 block truncate text-[11px]">
                {user.email}
              </span>
            </span>
            <ChevronsUpDown size={14} className="text-text-3 shrink-0" aria-hidden="true" />
          </>
        )}
      </button>
    ) : (
      <button
        ref={triggerRef}
        type="button"
        aria-label="Menu da conta"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((value) => !value)
        }}
        className="grid size-9 place-items-center rounded-full transition-transform duration-(--dur-fast) ease-(--ease) active:scale-95"
      >
        <Avatar name={user.name} email={user.email} image={user.image ?? null} size={28} />
      </button>
    )

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setOpen(true)
        else close()
      }}
      trigger={trigger}
      side={side}
      align={align}
      panelLabel="Menu da conta"
      className={cn(
        'w-62 p-1.5',
        variant === 'chip' && !compact && 'w-[calc(var(--sidebar-w)-16px)]',
      )}
    >
      <div ref={panelRef} role="menu" onKeyDown={onKeyDown} className="flex flex-col gap-0.5">
        <div className="flex items-center gap-2.5 px-2.5 py-2">
          <Avatar name={user.name} email={user.email} image={user.image ?? null} size={36} />
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold">{user.name}</span>
            <span title={user.email} className="text-text-3 block truncate text-xs">
              {user.email}
            </span>
          </span>
        </div>
        <div className="bg-border my-1 h-px" role="separator" />
        {entry(<LayoutGrid size={15} aria-hidden="true" />, 'Workflows', '/app')}
        {entry(<Plug size={15} aria-hidden="true" />, 'Conectar IA', '/app/conta/ia')}
        {entry(<User size={15} aria-hidden="true" />, 'Conta', '/app/conta')}
        {onShortcuts !== undefined && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close()
              onShortcuts()
            }}
            className={ITEM}
          >
            <Keyboard size={15} aria-hidden="true" />
            Atalhos de teclado
          </button>
        )}
        <div className="bg-border my-1 h-px" role="separator" />
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            close()
            void signOut()
          }}
          className={cn(ITEM, 'text-err/90 hover:text-err')}
        >
          <LogOut size={15} aria-hidden="true" />
          Sair
        </button>
      </div>
    </Popover>
  )
}
