import { describe, expect, it } from 'vitest'
import {
  badgeOf,
  listingPath,
  listingUrl,
  parseCommunityParams,
  shareBlockOf,
  toggleStar,
  writeCommunityParams,
} from './communityParams'

describe('parâmetros da comunidade', () => {
  it('lê e escreve busca e ordem na URL', () => {
    expect(parseCommunityParams(new URLSearchParams(''))).toEqual({ q: '', sort: 'stars' })
    const written = writeCommunityParams(new URLSearchParams(''), { q: 'revisão', sort: 'recent' })
    expect(written.toString()).toBe('q=revis%C3%A3o&ordem=recentes')
    expect(parseCommunityParams(written)).toEqual({ q: 'revisão', sort: 'recent' })
    expect(writeCommunityParams(written, { q: ' ', sort: 'stars' }).toString()).toBe('')
  })

  it('monta o link da listagem', () => {
    expect(listingPath('a b')).toBe('/app/comunidade/a%20b')
    expect(listingUrl('https://agentis.app', 'x')).toBe('https://agentis.app/app/comunidade/x')
  })

  it('escolhe o selo do cartão', () => {
    expect(badgeOf(null)).toBeNull()
    expect(badgeOf(undefined)).toBeNull()
    expect(badgeOf({ kind: 'source', listingId: 'l', shared: true })).toBe('shared')
    expect(badgeOf({ kind: 'source', listingId: 'l', shared: false })).toBeNull()
    expect(badgeOf({ kind: 'copy', listingId: 'l', following: true })).toBe('following')
    expect(badgeOf({ kind: 'copy', listingId: 'l', following: false })).toBe('frozen')
  })

  it('diz por que não dá para compartilhar', () => {
    expect(shareBlockOf({ kind: 'copy', listingId: 'l', following: true }, 3)).toBe('linked')
    expect(shareBlockOf(null, 0)).toBe('empty')
    expect(shareBlockOf({ kind: 'source', listingId: 'l', shared: false }, 1)).toBeNull()
  })

  it('liga e desliga a estrela sem contar duas vezes', () => {
    const base = { starredByMe: false, starCount: 2 }
    expect(toggleStar(base, true)).toEqual({ starredByMe: true, starCount: 3 })
    expect(toggleStar(base, false)).toBe(base)
    expect(toggleStar({ starredByMe: true, starCount: 0 }, false)).toEqual({
      starredByMe: false,
      starCount: 0,
    })
  })
})
