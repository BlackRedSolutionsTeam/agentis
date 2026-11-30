import { motion } from 'motion/react'
import { useId } from 'react'
import { AGENT_COLORS, type AgentColor } from '@agentis/core'
import { SPRING } from '@/shared/motion'
import { AGENT_COLOR_HEX, AGENT_COLOR_LABEL } from '@/shared/ui/agentVisuals'

interface ColorSwatchesProps {
  value: AgentColor
  onChange: (color: AgentColor) => void
}

export function ColorSwatches({ value, onChange }: ColorSwatchesProps) {
  const group = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <span id={`${group}-label`} className="text-text-2 text-xs font-medium">
        Cor
      </span>
      <div role="radiogroup" aria-labelledby={`${group}-label`} className="flex flex-wrap gap-2">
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
              className="relative grid size-8 place-items-center rounded-full transition-transform duration-(--dur-fast) ease-(--ease) hover:scale-110 active:scale-95"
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
                className="size-5 rounded-full"
                style={{ background: AGENT_COLOR_HEX[color] }}
                aria-hidden="true"
              />
            </button>
          )
        })}
      </div>
    </div>
  )
}
