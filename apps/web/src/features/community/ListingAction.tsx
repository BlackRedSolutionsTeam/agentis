import { AnimatePresence, motion } from 'motion/react'
import { Download, FolderOpen } from 'lucide-react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { workflowPath } from '@/app/appNav'
import type { CommunityListing } from '@/shared/api/contract'
import { useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'

interface ListingActionProps {
  listing: CommunityListing
  onImport: () => void
  className?: string
}

export function ListingAction({ listing, onImport, className }: ListingActionProps) {
  const navigate = useNavigate()
  const reduced = useEffectsLevel() === 'reduced'
  const copyId = listing.myCopyId
  const state = listing.mine ? 'mine' : copyId !== null ? 'copy' : 'import'

  let content: ReactNode
  if (listing.mine) {
    content = (
      <span className="text-text-3 inline-flex h-8 items-center px-1 text-[12px] pointer-coarse:h-11">
        Seu workflow
      </span>
    )
  } else if (copyId !== null) {
    content = (
      <Button
        variant="secondary"
        onClick={() => {
          void navigate(workflowPath(copyId))
        }}
        className="pointer-coarse:h-11"
      >
        <FolderOpen size={14} aria-hidden="true" />
        Abrir sua cópia
      </Button>
    )
  } else {
    content = (
      <Button
        variant="primary"
        onClick={onImport}
        aria-label={`Importar ${listing.name}`}
        className="pointer-coarse:h-11"
      >
        <Download size={14} aria-hidden="true" />
        Importar
      </Button>
    )
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={state}
        variants={reduced ? variants.reducedFade : variants.fade}
        initial="hidden"
        animate="visible"
        exit="exit"
        className={cn('relative z-20 inline-flex', className)}
      >
        {content}
      </motion.span>
    </AnimatePresence>
  )
}
