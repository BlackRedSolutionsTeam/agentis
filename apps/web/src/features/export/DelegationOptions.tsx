import { AnimatePresence, motion } from 'motion/react'
import { Plus, X } from 'lucide-react'
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  exportOptionsPatchSchema,
  type DelegationMode,
  type ExportOptions,
  type ExportOptionsPatch,
} from '@agentis/core'
import { DURATION, EASE, SPRING, useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { CONTROL_CLASS } from '@/shared/ui/Field'
import { cn } from '@/shared/ui/cn'

const DEPTH_RANGE = { min: 2, max: 10 } as const
const TIMEOUT_RANGE = { min: 1, max: 60 } as const
const MAX_COMMANDS = 20

const MODES: readonly { value: DelegationMode; title: string; hint: string }[] = [
  {
    value: 'central',
    title: 'Despacho central (recomendado)',
    hint: 'O agente principal chama os outros, um de cada vez.',
  },
  {
    value: 'sessions',
    title: 'Sessões novas (avançado)',
    hint: 'Cada delegação abre uma sessão nova da IA, que pode delegar de novo. Claude Code e Codex.',
  },
]

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)))
}

interface SwitchRowProps {
  label: string
  hint: string
  checked: boolean
  onChange: (next: boolean) => void
}

function SwitchRow({ label, hint, checked, onChange }: SwitchRowProps) {
  const id = useId()
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <div className="flex items-start gap-3">
      <button
        type="button"
        role="switch"
        id={id}
        aria-checked={checked}
        aria-describedby={`${id}-hint`}
        aria-label={label}
        onClick={() => {
          onChange(!checked)
        }}
        className={cn(
          'relative mt-0.5 inline-flex h-5 w-9 shrink-0 after:absolute after:top-1/2 after:left-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2 items-center rounded-full border transition-colors duration-(--dur-fast) ease-(--ease) active:scale-[.97]',
          checked ? 'border-agent bg-agent/80' : 'border-border-strong bg-surface-3',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'bg-text absolute left-0.5 size-3.5 rounded-full',
            reduced ? '' : 'transition-transform duration-(--dur-fast) ease-(--ease)',
            checked ? 'translate-x-4' : 'translate-x-0',
          )}
        />
      </button>
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block cursor-pointer text-[13px] font-medium">
          {label}
        </label>
        <p id={`${id}-hint`} className="text-text-3 mt-0.5 text-xs">
          {hint}
        </p>
      </div>
    </div>
  )
}

interface ModePickerProps {
  value: DelegationMode
  onChange: (next: DelegationMode) => void
}

function ModePicker({ value, onChange }: ModePickerProps) {
  const group = useId()
  const buttons = useRef<(HTMLButtonElement | null)[]>([])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const current = Math.max(
      0,
      MODES.findIndex((mode) => mode.value === value),
    )
    const last = MODES.length - 1
    const nextIndex = {
      ArrowRight: current === last ? 0 : current + 1,
      ArrowDown: current === last ? 0 : current + 1,
      ArrowLeft: current === 0 ? last : current - 1,
      ArrowUp: current === 0 ? last : current - 1,
      Home: 0,
      End: last,
    }[event.key]
    const next = nextIndex === undefined ? undefined : MODES[nextIndex]
    if (nextIndex === undefined || next === undefined) return
    event.preventDefault()
    onChange(next.value)
    buttons.current[nextIndex]?.focus()
  }

  return (
    <div
      role="radiogroup"
      aria-label="Modo de delegação"
      onKeyDown={onKeyDown}
      className="flex flex-col gap-1.5"
    >
      {MODES.map((mode, index) => {
        const active = mode.value === value
        return (
          <button
            key={mode.value}
            ref={(element) => {
              buttons.current[index] = element
            }}
            type="button"
            role="radio"
            tabIndex={active ? 0 : -1}
            aria-checked={active}
            aria-describedby={`${group}-${mode.value}`}
            onClick={() => {
              onChange(mode.value)
            }}
            className={cn(
              'relative flex items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors duration-(--dur-fast) ease-(--ease) active:scale-[.99]',
              active ? 'border-agent/55' : 'border-border bg-surface-2 hover:border-border-strong',
            )}
          >
            {active && (
              <motion.span
                layoutId={`${group}-mode`}
                transition={SPRING.soft}
                aria-hidden="true"
                className="bg-agent/8 absolute inset-0 rounded-lg"
              />
            )}
            <span
              aria-hidden="true"
              className={cn(
                'relative mt-1 flex size-3.5 shrink-0 items-center justify-center rounded-full border',
                active ? 'border-agent' : 'border-border-strong',
              )}
            >
              {active && (
                <motion.span
                  layoutId={`${group}-dot`}
                  transition={SPRING.soft}
                  className="bg-agent size-2 rounded-full"
                />
              )}
            </span>
            <span className="relative min-w-0 flex-1">
              <span className="block text-[13px] font-semibold">{mode.title}</span>
              <span id={`${group}-${mode.value}`} className="text-text-2 mt-0.5 block text-xs">
                {mode.hint}
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

interface CommandChipsProps {
  commands: readonly string[]
  onChange: (next: string[]) => void
}

function CommandChips({ commands, onChange }: CommandChipsProps) {
  const id = useId()
  const reduced = useEffectsLevel() === 'reduced'
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)

  function add(): void {
    const value = draft.trim()
    if (value.length === 0) return
    if (commands.includes(value)) {
      setDraft('')
      return
    }
    const parsed = exportOptionsPatchSchema.safeParse({ allowedCommands: [...commands, value] })
    if (!parsed.success) {
      setError(
        commands.length >= MAX_COMMANDS
          ? `No máximo ${MAX_COMMANDS} comandos.`
          : 'Comando inválido: até 100 caracteres, sem parênteses, asterisco nem quebra de linha.',
      )
      return
    }
    setError(null)
    setDraft('')
    onChange([...commands, value])
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-text-2 text-xs font-medium">
        Comandos liberados nas sessões
      </label>
      <p id={`${id}-hint`} className="text-text-3 text-xs">
        Cada comando liberado roda sem pedir sua confirmação no Claude (por exemplo, npm test).
        Deixe vazio para não liberar nenhum.
      </p>
      <ul className="flex flex-wrap gap-1.5" aria-label="Comandos liberados">
        <AnimatePresence initial={false}>
          {commands.map((command) => (
            <motion.li
              key={command}
              variants={reduced ? variants.reducedFade : variants.listItem}
              initial="hidden"
              animate="visible"
              exit="exit"
              layout={!reduced}
              className="bg-surface-3 border-border-strong flex items-center gap-1 rounded-md border py-0.5 pr-1 pl-2 font-mono text-[11px]"
            >
              {command}
              <button
                type="button"
                aria-label={`Remover ${command}`}
                onClick={() => {
                  onChange(commands.filter((item) => item !== command))
                }}
                className="text-text-3 hover:text-text rounded p-0.5 transition-colors duration-(--dur-fast)"
              >
                <X size={12} aria-hidden="true" />
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <div className="flex gap-1.5">
        <input
          id={id}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value)
            setError(null)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              add()
            }
          }}
          aria-describedby={`${id}-hint`}
          aria-invalid={error !== null}
          placeholder="npm test"
          maxLength={100}
          spellCheck={false}
          className={`${CONTROL_CLASS} h-8 font-mono text-xs`}
        />
        <Button variant="secondary" aria-label="Adicionar comando" onClick={add}>
          <Plus size={14} aria-hidden="true" />
        </Button>
      </div>
      <AnimatePresence initial={false}>
        {error !== null && (
          <motion.p
            key="error"
            role="alert"
            initial={{ opacity: 0, x: 4 }}
            animate={{
              opacity: 1,
              x: 0,
              transition: { duration: DURATION.base, ease: EASE.standard },
            }}
            exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
            className="text-err text-xs"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}

interface RevealProps {
  show: boolean
  name: string
  children: ReactNode
}

function Reveal({ show, name, children }: RevealProps) {
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          key={name}
          variants={reduced ? variants.reducedFade : variants.rowItem}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="overflow-hidden"
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

interface DelegationOptionsProps {
  options: ExportOptions
  hasDelegation: boolean
  codexSelected: boolean
  onChange: (patch: ExportOptionsPatch) => void
}

export function DelegationOptions({
  options,
  hasDelegation,
  codexSelected,
  onChange,
}: DelegationOptionsProps) {
  const depthId = useId()
  const timeoutId = useId()
  const sessions = hasDelegation && options.delegationMode === 'sessions'

  return (
    <section aria-label="Delegação e quadro" className="flex flex-col gap-3">
      <Reveal show={hasDelegation} name="delegation">
        <div className="flex flex-col gap-3 pb-1">
          <h3 className="text-text-3 font-mono text-[11px] font-medium tracking-[0.04em] uppercase">
            Delegação
          </h3>
          <ModePicker
            value={options.delegationMode}
            onChange={(delegationMode) => {
              onChange({ delegationMode })
            }}
          />
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <label htmlFor={depthId} className="text-text-2 text-xs font-medium">
                Profundidade máxima
              </label>
              <span className="tabular text-text font-mono text-xs">{options.maxDepth}</span>
            </div>
            <input
              id={depthId}
              type="range"
              min={DEPTH_RANGE.min}
              max={DEPTH_RANGE.max}
              step={1}
              value={options.maxDepth}
              aria-describedby={`${depthId}-hint`}
              onChange={(event) => {
                const value = Number(event.target.value)
                if (Number.isFinite(value)) {
                  onChange({ maxDepth: clamp(value, DEPTH_RANGE.min, DEPTH_RANGE.max) })
                }
              }}
              className="accent-agent h-6 w-full"
            />
            <p id={`${depthId}-hint`} className="text-text-3 text-xs">
              Máximo de agentes encadeados (2 a 10). Acima disso o pedido é recusado.
            </p>
          </div>
        </div>
      </Reveal>

      <Reveal show={sessions} name="sessions">
        <div className="border-border flex flex-col gap-3 rounded-lg border p-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={timeoutId} className="text-text-2 text-xs font-medium">
              Tempo por delegação (min)
            </label>
            <p id={`${timeoutId}-hint`} className="text-text-3 text-xs">
              Depois disso a sessão é encerrada. De 1 a 60.
            </p>
            <input
              id={timeoutId}
              type="number"
              inputMode="numeric"
              min={TIMEOUT_RANGE.min}
              max={TIMEOUT_RANGE.max}
              aria-describedby={`${timeoutId}-hint`}
              value={options.sessionTimeoutMinutes}
              onChange={(event) => {
                const value = Number(event.target.value)
                if (event.target.value !== '' && Number.isFinite(value)) {
                  onChange({
                    sessionTimeoutMinutes: clamp(value, TIMEOUT_RANGE.min, TIMEOUT_RANGE.max),
                  })
                }
              }}
              className={`${CONTROL_CLASS} h-8 w-24 font-mono text-xs`}
            />
          </div>
          <CommandChips
            commands={options.allowedCommands}
            onChange={(allowedCommands) => {
              onChange({ allowedCommands })
            }}
          />
          <Reveal show={codexSelected} name="codex-network">
            <div className="pt-0.5">
              <SwitchRow
                label="Permitir internet nas sessões do Codex"
                hint="Opcional: libera a internet para os comandos das sessões do Codex abertas pelo Agentis. Abrir outra sessão não precisa dela."
                checked={options.codexSandboxNetwork}
                onChange={(codexSandboxNetwork) => {
                  onChange({ codexSandboxNetwork })
                }}
              />
            </div>
          </Reveal>
        </div>
      </Reveal>

      <SwitchRow
        label="Quadro de coordenação"
        hint="Os agentes avisam em um registro quais arquivos vão editar, para não pisarem em mudanças suas ou de outro agente."
        checked={options.board}
        onChange={(board) => {
          onChange({ board })
        }}
      />
    </section>
  )
}
