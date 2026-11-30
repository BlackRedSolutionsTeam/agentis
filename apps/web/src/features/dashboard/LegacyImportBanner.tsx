import { motion } from 'motion/react'
import { HardDriveUpload } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import {
  getBrowserStorage,
  importLegacyWorkflows,
  markLegacyHandled,
  type LegacyWorkflow,
} from '@/features/workspace'
import { queryKeys } from '@/shared/api/queryKeys'
import { workflowsApi } from '@/shared/api/workflowsApi'
import { useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { Spinner } from '@/shared/ui/Spinner'
import { toast } from '@/shared/ui/toastStore'

interface LegacyImportBannerProps {
  entries: readonly LegacyWorkflow[]
  onDone: () => void
}

export function LegacyImportBanner({ entries, onDone }: LegacyImportBannerProps) {
  const reduced = useEffectsLevel() === 'reduced'
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)

  async function run(): Promise<void> {
    setBusy(true)
    const report = await importLegacyWorkflows(entries, (text) =>
      workflowsApi.importAgentFile(text),
    )
    await markLegacyHandled(getBrowserStorage(), 'imported')
    await client.invalidateQueries({ queryKey: queryKeys.workflows })
    setBusy(false)
    toast(
      report.failed === 0
        ? `${report.imported} workflows importados deste navegador.`
        : `${report.imported} importados, ${report.failed} não puderam ser lidos.`,
      { kind: report.failed === 0 ? 'success' : 'info' },
    )
    onDone()
  }

  async function dismiss(): Promise<void> {
    await markLegacyHandled(getBrowserStorage(), 'dismissed')
    onDone()
  }

  return (
    <motion.div
      variants={reduced ? variants.reducedFade : variants.bannerDrop}
      initial="hidden"
      animate="visible"
      exit="exit"
      role="status"
      className="bg-surface-2 border-agent/40 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-[13px]"
    >
      <HardDriveUpload size={16} className="text-agent shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 basis-56">
        Encontramos {entries.length} {entries.length === 1 ? 'workflow salvo' : 'workflows salvos'}{' '}
        neste navegador. Importe para a sua conta.
      </p>
      <Button
        variant="ghost"
        disabled={busy}
        onClick={() => void dismiss()}
        className="h-9 pointer-coarse:h-11"
      >
        Agora não
      </Button>
      <Button
        variant="primary"
        disabled={busy}
        onClick={() => void run()}
        className="h-9 pointer-coarse:h-11"
      >
        {busy && <Spinner size={14} />}
        Importar {entries.length}
      </Button>
    </motion.div>
  )
}
