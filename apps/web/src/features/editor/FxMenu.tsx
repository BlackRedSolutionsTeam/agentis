import { Check, Zap } from 'lucide-react'
import { useState } from 'react'
import { useEffectsStore, usePrefersReducedMotion, type EnergyPreference } from '@/shared/motion'
import { IconButton } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { Popover } from '@/shared/ui/Popover'

type Choice = EnergyPreference | 'off'

const CHOICES: { id: Choice; label: string; hint: string }[] = [
  { id: 'auto', label: 'Automática', hint: 'Ajusta pela quantidade de ligações' },
  { id: 'high', label: 'Alta', hint: 'Pulsos, cometas e brilho' },
  { id: 'medium', label: 'Média', hint: 'Cometa só no que está em foco' },
  { id: 'low', label: 'Baixa', hint: 'Movimento só no que está em foco' },
  { id: 'off', label: 'Desligada', hint: 'Ligações estáticas' },
]

export function FxMenu() {
  const [open, setOpen] = useState(false)
  const preference = useEffectsStore((state) => state.preference)
  const energy = useEffectsStore((state) => state.energy)
  const setPreference = useEffectsStore((state) => state.setPreference)
  const setEnergy = useEffectsStore((state) => state.setEnergy)
  const systemReduced = usePrefersReducedMotion()
  const current: Choice = systemReduced || preference === 'reduced' ? 'off' : energy

  function choose(choice: Choice): void {
    if (choice === 'off') {
      setPreference('reduced')
    } else {
      setPreference('full')
      setEnergy(choice)
    }
    setOpen(false)
  }

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="end"
      panelLabel="Energia das ligações"
      className="w-64"
      trigger={
        <IconButton
          label="Energia das ligações"
          tooltipSuppressed={open}
          aria-haspopup="dialog"
          aria-expanded={open}
          icon={<Zap size={16} aria-hidden="true" />}
          onClick={() => {
            setOpen(!open)
          }}
        />
      }
    >
      <p className="text-text-3 px-2.5 pt-1 pb-1.5 text-[11px] font-medium tracking-[0.04em] uppercase">
        Energia das ligações
      </p>
      <div role="radiogroup" aria-label="Energia das ligações">
        {CHOICES.map((choice) => {
          const checked = choice.id === current
          return (
            <button
              key={choice.id}
              type="button"
              role="radio"
              aria-checked={checked}
              disabled={systemReduced && choice.id !== 'off'}
              onClick={() => {
                choose(choice.id)
              }}
              className={cn(
                'hover:bg-surface-3 flex w-full items-start gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors duration-(--dur-fast) disabled:opacity-40',
                checked && 'bg-surface-3',
              )}
            >
              <span className="mt-0.5 grid size-4 place-items-center">
                {checked && <Check size={14} className="text-agent" aria-hidden="true" />}
              </span>
              <span>
                <span className="block text-[13px] font-medium">{choice.label}</span>
                <span className="text-text-3 block text-xs">{choice.hint}</span>
              </span>
            </button>
          )
        })}
      </div>
      {systemReduced && (
        <p className="text-text-3 px-2.5 pt-1.5 pb-1 text-xs">
          O sistema pede movimento reduzido, então a energia fica desligada.
        </p>
      )}
    </Popover>
  )
}
