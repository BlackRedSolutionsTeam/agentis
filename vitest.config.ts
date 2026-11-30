import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: ['packages/core', 'apps/web', 'apps/web/vitest.dom.config.ts', 'apps/api'],
  },
})
