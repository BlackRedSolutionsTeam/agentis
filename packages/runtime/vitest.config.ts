import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    name: 'runtime',
    environment: 'node',
    include: ['test/**/*.test.ts'],
    testTimeout: 60000,
    pool: 'forks',
    setupFiles: ['test/setup.ts'],
  },
})
