import { z } from 'zod'

export const settingsRecord = z.object({
  format: z.literal('agentis.settings'),
  version: z.literal(1),
  effects: z.enum(['full', 'reduced']).catch('full'),
})

export type Settings = Omit<z.infer<typeof settingsRecord>, 'format' | 'version'>

export const DEFAULT_SETTINGS: Settings = {
  effects: 'full',
}
