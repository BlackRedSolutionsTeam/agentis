import type { ReactNode } from 'react'

interface StatTileProps {
  icon: ReactNode
  value: number
  singular: string
  plural: string
}

export function StatTile({ icon, value, singular, plural }: StatTileProps) {
  return (
    <div className="bg-surface-2 border-border flex items-center gap-2 rounded-md border px-3 py-2">
      <span className="text-text-3">{icon}</span>
      <span className="tabular text-[15px] font-semibold">{value}</span>
      <span className="text-text-2 text-xs">{value === 1 ? singular : plural}</span>
    </div>
  )
}
