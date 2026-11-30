import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { DURATION, EASE, useEffectsLevel } from '@/shared/motion'

interface TabPanelProps {
  id: string
  children: ReactNode
}

export function TabPanel({ id, children }: TabPanelProps) {
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <motion.div
      key={id}
      role="tabpanel"
      initial={{ opacity: 0, y: reduced ? 0 : 4 }}
      animate={{ opacity: 1, y: 0, transition: { duration: DURATION.swap, ease: EASE.standard } }}
      className="flex flex-col gap-4 px-4 pt-4 pb-6"
    >
      {children}
    </motion.div>
  )
}
