import { describe, expect, it } from 'vitest'
import { navKeyOf, pageKeyOf, routeGroupOf, workflowPath } from './appNav'

describe('navegação do app', () => {
  it('marca o item ativo da barra lateral', () => {
    expect(navKeyOf('/app')).toBe('workflows')
    expect(navKeyOf('/app/conta')).toBe('conta')
    expect(navKeyOf('/app/conta/seguranca')).toBe('conta')
    expect(navKeyOf('/app/conta/ia')).toBe('ia')
  })

  it('agrupa as rotas para a transição', () => {
    expect(routeGroupOf('/entrar')).toBe('auth')
    expect(routeGroupOf('/verificar-email')).toBe('auth')
    expect(routeGroupOf('/app')).toBe('app')
    expect(routeGroupOf('/app/conta/ia')).toBe('app')
    expect(routeGroupOf('/app/w/abc')).toBe('canvas')
  })

  it('dentro do painel só troca a página entre painel e conta', () => {
    expect(pageKeyOf('/app')).toBe('workflows')
    expect(pageKeyOf('/app/conta/ia')).toBe('conta')
    expect(pageKeyOf('/app/conta')).toBe('conta')
  })

  it('monta o caminho do canvas', () => {
    expect(workflowPath('a b')).toBe('/app/w/a%20b')
  })
})
