import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { CircleAlert, Copy, ShieldAlert, Star } from 'lucide-react'
import { useId, useState } from 'react'
import { errorMessage } from '@/shared/api/http'
import { workflowListQuery } from '@/shared/api/workflowList'
import { SPRING, useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { CopyButton } from '@/shared/ui/CopyButton'
import { CONTROL_CLASS } from '@/shared/ui/Field'
import { Modal } from '@/shared/ui/Modal'
import { Skeleton } from '@/shared/ui/Skeleton'
import { Spinner } from '@/shared/ui/Spinner'
import { toast } from '@/shared/ui/toastStore'
import { countLabel, listingUrl, SHARE_BLOCK_REASON, shareBlockOf } from './communityParams'
import { useCommunityUi } from './communityUiStore'
import { useCommunityStatus, useSetShared } from './useCommunity'

interface ShareDialogProps {
  workflowId: string | null
  onClose: () => void
  agentCount?: number
}

export function ShareDialog({ workflowId, onClose, agentCount }: ShareDialogProps) {
  const [shown, setShown] = useState(workflowId)
  if (workflowId !== null && workflowId !== shown) setShown(workflowId)
  return (
    <Modal
      open={workflowId !== null}
      onClose={onClose}
      title="Compartilhar na comunidade"
      className="max-w-[480px]"
      sheetOnMobile
    >
      {shown !== null && (
        <ShareBody key={shown} workflowId={shown} agentCount={agentCount} onClose={onClose} />
      )}
    </Modal>
  )
}

interface SwitchProps {
  checked: boolean
  disabled: boolean
  busy: boolean
  labelledBy: string
  describedBy: string
  onChange: (next: boolean) => void
}

function Switch({ checked, disabled, busy, labelledBy, describedBy, onChange }: SwitchProps) {
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      aria-busy={busy}
      disabled={disabled}
      onClick={() => {
        onChange(!checked)
      }}
      className={cn(
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors duration-(--dur-fast) ease-(--ease) disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-agent border-agent' : 'bg-surface-3 border-border-strong',
      )}
    >
      <motion.span
        initial={false}
        animate={{ x: checked ? 20 : 0 }}
        transition={reduced ? { duration: 0 } : SPRING.soft}
        className="bg-text grid size-[18px] place-items-center rounded-full shadow"
      >
        {busy && <Spinner size={10} />}
      </motion.span>
    </button>
  )
}

interface ShareBodyProps {
  workflowId: string
  agentCount: number | undefined
  onClose: () => void
}

function ShareBody({ workflowId, agentCount, onClose }: ShareBodyProps) {
  const reduced = useEffectsLevel() === 'reduced'
  const labelId = useId()
  const hintId = useId()
  const workflows = useQuery(workflowListQuery)
  const workflow = workflows.data?.find((item) => item.id === workflowId)
  const block = shareBlockOf(workflow?.community, agentCount ?? workflow?.agentCount ?? 0)
  const linked = block === 'linked'
  const status = useCommunityStatus(workflowId, workflow !== undefined && !linked)
  const setShared = useSetShared(workflowId)
  const current = status.data ?? null
  const shared =
    setShared.isPending && setShared.variables !== undefined
      ? setShared.variables
      : (current?.shared ?? false)
  const loading = workflow === undefined || (!linked && status.isPending)
  const disabled = loading || setShared.isPending || (block !== null && !shared)
  const fade = reduced ? variants.reducedFade : variants.fade

  return (
    <div className="flex flex-col gap-4 px-6 pt-3 pb-5">
      {workflow !== undefined && (
        <p className="text-text-2 truncate text-[13px]">
          Workflow <span className="text-text font-medium">«{workflow.name}»</span>
        </p>
      )}

      <div className="bg-surface-2 border-border flex items-start gap-3 rounded-lg border p-3">
        <div className="min-w-0 flex-1">
          <p id={labelId} className="text-[13px] font-medium">
            Compartilhar na comunidade
          </p>
          <p id={hintId} className="text-text-2 mt-0.5 text-xs leading-relaxed">
            Quem tem conta encontra este workflow na Comunidade, dá estrela e importa uma cópia que
            recebe as suas atualizações.
          </p>
        </div>
        {loading ? (
          <Skeleton className="h-6 w-11 rounded-full" />
        ) : (
          <Switch
            checked={shared}
            disabled={disabled}
            busy={setShared.isPending}
            labelledBy={labelId}
            describedBy={hintId}
            onChange={(next) => {
              setShared.mutate(next)
            }}
          />
        )}
      </div>

      <AnimatePresence initial={false}>
        {block !== null && workflow !== undefined && (
          <motion.p
            key="block"
            variants={fade}
            initial="hidden"
            animate="visible"
            exit="exit"
            role="note"
            className="text-text-2 flex items-start gap-2 text-xs leading-relaxed"
          >
            <CircleAlert size={14} className="text-warn mt-px shrink-0" aria-hidden="true" />
            {SHARE_BLOCK_REASON[block]}
          </motion.p>
        )}
      </AnimatePresence>

      <p className="border-warn/40 bg-warn/8 text-text-2 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs leading-relaxed">
        <ShieldAlert size={15} className="text-warn mt-px shrink-0" aria-hidden="true" />
        <span>
          Tudo o que está no workflow (instruções, skills e arquivos) fica visível para qualquer
          pessoa com conta no Agentis. Não coloque senhas, chaves de API nem dados pessoais.
        </span>
      </p>

      <AnimatePresence initial={false}>
        {setShared.isError && (
          <motion.p
            key="error"
            variants={fade}
            initial="hidden"
            animate="visible"
            exit="exit"
            role="alert"
            className="text-err text-xs"
          >
            {errorMessage(setShared.error, 'Não foi possível mudar o compartilhamento.')}
          </motion.p>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false} mode="wait">
        {current !== null && (
          <motion.div
            key={shared ? 'on' : 'off'}
            variants={fade}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="flex flex-col gap-3"
          >
            {shared ? (
              <div className="flex flex-col gap-1.5">
                <label htmlFor={`${labelId}-link`} className="text-text-2 text-xs font-medium">
                  Link
                </label>
                <div className="flex gap-2">
                  <input
                    id={`${labelId}-link`}
                    readOnly
                    value={listingUrl(window.location.origin, current.listingId)}
                    onFocus={(event) => {
                      event.currentTarget.select()
                    }}
                    className={cn(CONTROL_CLASS, 'h-10 min-w-0 flex-1 font-mono text-xs')}
                  />
                  <CopyButton
                    getText={() => listingUrl(window.location.origin, current.listingId)}
                    onFailed={() => {
                      toast('Não foi possível copiar o link.', { kind: 'error' })
                    }}
                    className="h-10"
                  />
                </div>
              </div>
            ) : (
              <p className="text-text-2 text-xs leading-relaxed">
                Fora da comunidade. As cópias que já existem ficam como estão e voltam a receber
                atualizações quando você compartilhar de novo.
              </p>
            )}
            <p className="text-text-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="inline-flex items-center gap-1">
                <Star size={12} aria-hidden="true" />
                {countLabel(current.starCount, 'estrela', 'estrelas')}
              </span>
              <span className="inline-flex items-center gap-1">
                <Copy size={12} aria-hidden="true" />
                {countLabel(current.copyCount, 'cópia', 'cópias')}
              </span>
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex justify-end">
        <Button variant="secondary" onClick={onClose} className="h-10 pointer-coarse:h-11">
          Fechar
        </Button>
      </div>
    </div>
  )
}

export function ShareDialogHost({ agentCount }: { agentCount?: number }) {
  const shareId = useCommunityUi((state) => state.shareId)
  const closeShare = useCommunityUi((state) => state.closeShare)
  return (
    <ShareDialog
      workflowId={shareId}
      onClose={closeShare}
      {...(agentCount === undefined ? {} : { agentCount })}
    />
  )
}
