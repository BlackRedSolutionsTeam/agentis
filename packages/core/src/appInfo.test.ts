import { describe, expect, it } from 'vitest'
import pkg from '../../../package.json' with { type: 'json' }
import { APP_INFO } from './appInfo'

describe('APP_INFO', () => {
  it('tem a mesma versão do package.json da raiz', () => {
    expect(APP_INFO).toEqual({ name: 'Agentis', version: pkg.version })
  })
})
