import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import prettier from 'eslint-config-prettier'
import { defineConfig, globalIgnores } from 'eslint/config'

const reactPatterns = [
  'react',
  'react-dom',
  'react/*',
  'react-dom/*',
  'react-router',
  'react-router/*',
]
const serverPatterns = [
  'hono',
  'hono/*',
  '@hono/*',
  'drizzle-orm',
  'drizzle-orm/*',
  'postgres',
  'better-auth',
  'better-auth/*',
  '@modelcontextprotocol/*',
]
const webServerPatterns = serverPatterns.filter((pattern) => !pattern.startsWith('better-auth'))
const webAuthServerPatterns = ['better-auth/adapters/*', 'better-auth/node', 'better-auth/api']
const crossFeaturePattern = '@/features/*/*'
const otherAppsPatterns = ['@agentis/web', '@agentis/web/*', '@agentis/api', '@agentis/api/*']

export default defineConfig([
  globalIgnores(['**/dist', 'apps/api/drizzle']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      globals: globals.node,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      'no-console': 'error',
    },
  },
  {
    files: ['packages/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [...reactPatterns, ...serverPatterns, ...otherAppsPatterns, '@/*'] },
      ],
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
    languageOptions: { globals: globals.browser },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            crossFeaturePattern,
            ...webServerPatterns,
            ...webAuthServerPatterns,
            '@agentis/api',
            '@agentis/api/*',
          ],
          paths: [
            {
              name: 'motion/react',
              importNames: ['usePresence'],
              message:
                'usePresence registra o componente no AnimatePresence e trava a saída; use useIsPresent.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/web/*.config.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['apps/api/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [...reactPatterns, '@agentis/web', '@agentis/web/*'] },
      ],
    },
  },
  {
    files: ['apps/api/src/logger.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['**/*.test.ts'],
    rules: {
      '@typescript-eslint/unbound-method': 'off',
    },
  },
  prettier,
])
