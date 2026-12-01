import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['src/index.ts', 'src/db/migrate.ts'],
  format: 'esm',
  platform: 'node',
  target: 'node26',
  clean: true,
  deps: { alwaysBundle: [/^@agentis\/(core|runtime)(\/|$)/] },
})
