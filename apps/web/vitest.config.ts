import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      name: 'web',
      environment: 'node',
      include: ['src/**/*.test.ts'],
      css: { include: [/styles\.css/] },
    },
  }),
)
