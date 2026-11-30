import { EdgeLabelRenderer } from '@xyflow/react'
import { motion } from 'motion/react'
import { X } from 'lucide-react'
import { DURATION, EASE } from '@/shared/motion'
import { Tooltip } from '@/shared/ui/Tooltip'
import { deleteItems } from './canvasActions'

interface EdgeDeleteButtonProps {
  id: string
  x: number
  y: number
  label?: string
}

export function EdgeDeleteButton({ id, x, y, label = 'Desligar skill' }: EdgeDeleteButtonProps) {
  return (
    <EdgeLabelRenderer>
      <div
        className="nodrag nopan absolute"
        style={{
          transform: `translate(-50%, -50%) translate(${x}px, ${y}px)`,
          pointerEvents: 'all',
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{
            opacity: 1,
            scale: 1,
            transition: { duration: DURATION.fast, ease: EASE.standard },
          }}
        >
          <Tooltip label={label} side="top">
            <button
              type="button"
              aria-label={label}
              onClick={() => {
                void deleteItems([], [id])
              }}
              className="edge-delete"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </Tooltip>
        </motion.div>
      </div>
    </EdgeLabelRenderer>
  )
}
