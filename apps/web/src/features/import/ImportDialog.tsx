import { AnimatePresence, motion } from 'motion/react'
import {
  Bot,
  Check,
  FilePlus2,
  Link2,
  Loader2,
  Replace,
  Sparkles,
  TriangleAlert,
  Network,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { CURRENT_AGENT_FILE_VERSION, DEFAULT_EXPORT_OPTIONS } from '@agentis/core'
import type { ImportMode, PendingImport } from './importTypes'
import { DURATION, EASE, SPRING } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { Modal } from '@/shared/ui/Modal'
import { StatTile } from '@/shared/ui/StatTile'

interface ImportDialogProps {
  pending: PendingImport | null
  currentName: string
  modes?: readonly ImportMode[]
  onConfirm: (mode: ImportMode) => Promise<void>
  onCancel: () => void
}

interface ModeCardProps {
  selected: boolean
  tone: 'default' | 'danger'
  icon: ReactNode
  title: string
  description: string
  onSelect: () => void
}

function ModeCard({ selected, tone, icon, title, description, onSelect }: ModeCardProps) {
  const danger = tone === 'danger'
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'flex w-full items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition duration-(--dur-fast) ease-(--ease) active:scale-[.99]',
        selected
          ? danger
            ? 'border-err/60 bg-err/10'
            : 'border-agent/60 bg-agent/10'
          : 'border-border bg-surface-2 hover:border-border-strong',
      )}
    >
      <span className={cn('mt-0.5', danger ? 'text-err' : 'text-agent')}>{icon}</span>
      <span className="flex-1">
        <span className="block text-[13px] font-semibold">{title}</span>
        <span className="text-text-2 mt-0.5 block text-xs">{description}</span>
      </span>
      <span
        aria-hidden="true"
        className={cn(
          'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border transition duration-(--dur-fast)',
          selected
            ? danger
              ? 'border-err bg-err text-on-accent'
              : 'border-agent bg-agent text-on-accent'
            : 'border-border-strong',
        )}
      >
        <AnimatePresence initial={false}>
          {selected && (
            <motion.span
              key="check"
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1, transition: SPRING.snappy }}
              exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
            >
              <Check size={11} strokeWidth={3} />
            </motion.span>
          )}
        </AnimatePresence>
      </span>
    </button>
  )
}

interface BodyProps {
  pending: PendingImport
  currentName: string
  modes: readonly ImportMode[]
  onConfirm: (mode: ImportMode) => Promise<void>
  onCancel: () => void
}

function ImportBody({ pending, currentName, modes, onConfirm, onCancel }: BodyProps) {
  const [chosen, setChosen] = useState<ImportMode>('new')
  const mode: ImportMode = modes.includes(chosen) ? chosen : (modes[0] ?? 'new')
  const setMode = setChosen
  const [busy, setBusy] = useState(false)
  const { workspace, migratedFrom } = pending
  const replacing = mode === 'replace'

  async function submit(): Promise<void> {
    setBusy(true)
    try {
      await onConfirm(mode)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="flex flex-col gap-4 px-6 pt-3 pb-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatTile
            icon={<Bot size={15} aria-hidden="true" />}
            value={workspace.agents.length}
            singular="agente"
            plural="agentes"
          />
          <StatTile
            icon={<Sparkles size={15} aria-hidden="true" />}
            value={workspace.skills.length}
            singular="skill"
            plural="skills"
          />
          <StatTile
            icon={<Link2 size={15} aria-hidden="true" />}
            value={workspace.links.length}
            singular="ligação"
            plural="ligações"
          />
          <StatTile
            icon={<Network size={15} aria-hidden="true" />}
            value={workspace.delegations.length}
            singular="delegação"
            plural="delegações"
          />
        </div>
        <p className="text-text-3 font-mono text-[11px] tracking-[0.04em] uppercase">
          Versão do arquivo: {migratedFrom ?? CURRENT_AGENT_FILE_VERSION}
        </p>
        {migratedFrom !== null && (
          <p className="text-warn bg-warn/5 border-warn/30 flex items-start gap-2 rounded-md border px-3 py-2 text-xs">
            <TriangleAlert size={14} className="mt-px shrink-0" aria-hidden="true" />
            Este arquivo é de uma versão antiga e foi atualizado.
            {migratedFrom < 3 &&
              ` As opções de exportação voltaram ao padrão: despacho central, quadro ligado, profundidade ${DEFAULT_EXPORT_OPTIONS.maxDepth}.`}
          </p>
        )}
        {modes.length > 1 && (
          <div role="radiogroup" aria-label="Como importar" className="flex flex-col gap-2">
            <ModeCard
              selected={!replacing}
              tone="default"
              icon={<FilePlus2 size={16} aria-hidden="true" />}
              title="Importar como novo workflow"
              description="Cria um workflow separado. Nada do que você já tem é alterado."
              onSelect={() => {
                setMode('new')
              }}
            />
            <ModeCard
              selected={replacing}
              tone="danger"
              icon={<Replace size={16} aria-hidden="true" />}
              title="Substituir este workflow"
              description={`Troca agentes, skills, ligações e delegações de «${currentName}» pelos do arquivo. O nome é mantido.`}
              onSelect={() => {
                setMode('replace')
              }}
            />
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2 px-6 pb-5">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
        <Button
          variant={replacing ? 'danger' : 'primary'}
          data-autofocus
          disabled={busy}
          onClick={() => {
            void submit()
          }}
        >
          {busy && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
          {replacing
            ? 'Substituir workflow'
            : modes.length === 1
              ? 'Importar como novo workflow'
              : 'Importar'}
        </Button>
      </div>
    </>
  )
}

const BOTH_MODES: readonly ImportMode[] = ['new', 'replace']

export function ImportDialog({
  pending,
  currentName,
  modes = BOTH_MODES,
  onConfirm,
  onCancel,
}: ImportDialogProps) {
  const [last, setLast] = useState(pending)
  if (pending !== null && pending !== last) setLast(pending)
  const shown = pending ?? last

  return (
    <Modal
      open={pending !== null}
      onClose={onCancel}
      title={`Importar «${shown?.workspace.name ?? ''}»`}
      className="max-w-[480px]"
    >
      {shown !== null && (
        <ImportBody
          pending={shown}
          currentName={currentName}
          modes={modes}
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      )}
    </Modal>
  )
}
