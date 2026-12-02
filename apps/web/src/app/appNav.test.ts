import { describe, expect, it } from 'vitest'
import { navKeyOf, pageKeyOf, routeGroupOf, workflowPath } from './appNav'

describe('navegação do app', () => {
  it('marca o item ativo da barra lateral', () => {
    expect(navKeyOf('/app')).toBe('inicio')
    expect(navKeyOf('/app/novidades')).toBe('novidades')
    expect(navKeyOf('/app/conta')).toBe('conta')
    expect(navKeyOf('/app/conta/seguranca')).toBe('conta')
    expect(navKeyOf('/app/conta/ia')).toBe('ia')
    expect(navKeyOf('/app/comunidade')).toBe('comunidade')
    expect(navKeyOf('/app/comunidade/abc')).toBe('comunidade')
    expect(navKeyOf('/app/ao-vivo')).toBe('aovivo')
  })

  it('agrupa as rotas para a transição', () => {
    expect(routeGroupOf('/entrar')).toBe('auth')
    expect(routeGroupOf('/verificar-email')).toBe('auth')
    expect(routeGroupOf('/app')).toBe('app')
    expect(routeGroupOf('/app/conta/ia')).toBe('app')
    expect(routeGroupOf('/app/w/abc')).toBe('canvas')
    expect(routeGroupOf('/app/comunidade/abc')).toBe('app')
  })

  it('dentro do painel troca a página entre painel, novidades, comunidade e conta', () => {
    expect(pageKeyOf('/app')).toBe('workflows')
    expect(pageKeyOf('/app/conta/ia')).toBe('conta')
    expect(pageKeyOf('/app/conta')).toBe('conta')
    expect(pageKeyOf('/app/comunidade')).toBe('comunidade')
    expect(pageKeyOf('/app/comunidade/abc')).toBe('comunidade-item')
    expect(pageKeyOf('/app/novidades')).toBe('novidades')
    expect(pageKeyOf('/app/ao-vivo')).toBe('ao-vivo')
  })

  it('monta o caminho do canvas', () => {
    expect(workflowPath('a b')).toBe('/app/w/a%20b')
  })
})
