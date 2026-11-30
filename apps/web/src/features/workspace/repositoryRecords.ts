import { z } from 'zod'
import { EXPORT_TARGET_IDS } from '@agentis/core'

export const settingsRecord = z.object({
  format: z.literal('agentis.settings'),
  version: z.literal(1),
  effects: z.enum(['full', 'reduced']).catch('full'),
  exportTargets: z.array(z.enum(EXPORT_TARGET_IDS)).catch([]),
})

export type Settings = Omit<z.infer<typeof settingsRecord>, 'format' | 'version'>

export const DEFAULT_SETTINGS: Settings = {
  effects: 'full',
  exportTargets: [],
}
