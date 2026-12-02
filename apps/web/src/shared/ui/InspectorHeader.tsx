import { Trash2, X } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { IconButton } from './Button'

interface InspectorHeaderProps {
  kind: 'agent' | 'skill'
  name: string
  accent: string
  avatar: ReactNode
  onDelete?: () => void
  onClose: () => void
  badge?: ReactNode
}

export function InspectorHeader({
  kind,
  name,
  accent,
  avatar,
  onDelete,
  onClose,
  badge,
}: InspectorHeaderProps) {
  const style = { '--accent': accent } as CSSProperties
  return (
    <header style={style} className="relative flex items-center gap-3 px-4 pt-5 pb-3">
      <span
        className="absolute inset-x-0 top-0 h-0.5 transition-colors duration-(--dur) ease-(--ease)"
        style={{ background: accent }}
        aria-hidden="true"
      />
      <span
        className="grid size-10 shrink-0 place-items-center rounded-xl border transition-colors duration-(--dur) ease-(--ease)"
        style={{
          color: accent,
          background: `color-mix(in oklab, ${accent} 14%, transparent)`,
          borderColor: `color-mix(in oklab, ${accent} 38%, var(--color-border))`,
        }}
        aria-hidden="true"
      >
        {avatar}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="text-text-3 font-mono text-[11px] font-medium tracking-[0.04em] uppercase">
            {kind === 'agent' ? 'Agente' : 'Skill'}
          </p>
          {badge}
        </div>
        <h2 className="font-display truncate text-[17px] leading-tight font-semibold">{name}</h2>
      </div>
      {onDelete !== undefined && (
        <IconButton
          label={kind === 'agent' ? 'Excluir agente' : 'Excluir skill'}
          shortcut="⌫"
          icon={<Trash2 size={16} aria-hidden="true" />}
          onClick={onDelete}
        />
      )}
      <IconButton
        label="Fechar painel"
        shortcut="Esc"
        icon={<X size={16} aria-hidden="true" />}
        onClick={onClose}
      />
    </header>
  )
}
