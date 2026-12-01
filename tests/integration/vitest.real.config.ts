import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  root: path.dirname(fileURLToPath(import.meta.url)),
  test: {
    name: 'integration-real',
    environment: 'node',
    include: ['cli-real.e2e.test.ts'],
    testTimeout: 700000,
    pool: 'forks',
    fileParallelism: false,
  },
})
