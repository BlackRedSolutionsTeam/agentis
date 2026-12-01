import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    name: 'integration',
    environment: 'node',
    include: ['*.e2e.test.ts'],
    exclude: ['cli-real.e2e.test.ts'],
    testTimeout: 180000,
    pool: 'forks',
  },
})
