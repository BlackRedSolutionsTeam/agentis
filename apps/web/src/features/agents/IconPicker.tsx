import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { AGENT_ICONS, type AgentColor, type AgentIcon } from '@agentis/core'
import { AGENT_COLOR_HEX, AGENT_ICON_COMPONENT, AGENT_ICON_LABEL } from '@/shared/ui/agentVisuals'
import { cn } from '@/shared/ui/cn'
import { Popover } from '@/shared/ui/Popover'

interface IconPickerProps {
  value: AgentIcon
  color: AgentColor
  onChange: (icon: AgentIcon) => void
}

export function IconPicker({ value, color, onChange }: IconPickerProps) {
  const [open, setOpen] = useState(false)
  const Current = AGENT_ICON_COMPONENT[value]
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-text-2 text-xs font-medium">Ícone</span>
      <Popover
        open={open}
        onOpenChange={setOpen}
        panelLabel="Escolher ícone"
        className="w-64 p-2"
        trigger={
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => {
              setOpen(!open)
            }}
            className="bg-surface-2 border-border hover:border-border-strong flex h-8 items-center gap-2 rounded-md border px-2.5 text-[13px] transition-colors duration-(--dur-fast)"
          >
            <Current size={16} style={{ color: AGENT_COLOR_HEX[color] }} aria-hidden="true" />
            {AGENT_ICON_LABEL[value]}
            <ChevronDown size={14} className="text-text-3" aria-hidden="true" />
          </button>
        }
      >
        <div role="listbox" aria-label="Ícones" className="grid grid-cols-6 gap-1">
          {AGENT_ICONS.map((icon) => {
            const Icon = AGENT_ICON_COMPONENT[icon]
            const selected = icon === value
            return (
              <button
                key={icon}
                type="button"
                role="option"
                aria-selected={selected}
                aria-label={AGENT_ICON_LABEL[icon]}
                title={AGENT_ICON_LABEL[icon]}
                onClick={() => {
                  onChange(icon)
                  setOpen(false)
                }}
                className={cn(
                  'text-text-2 hover:bg-surface-3 hover:text-text grid size-9 place-items-center rounded-md transition-colors duration-(--dur-fast)',
                  selected && 'bg-surface-3 text-text',
                )}
              >
                <Icon size={18} aria-hidden="true" />
              </button>
            )
          })}
        </div>
      </Popover>
    </div>
  )
}
