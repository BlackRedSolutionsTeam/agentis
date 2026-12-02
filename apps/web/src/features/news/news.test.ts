import { describe, expect, it } from 'vitest'
import { formatNewsDate, isThisWeek, latestNews, NEWS, newsPath, type NewsItem } from './news'

function item(id: string, date: string): NewsItem {
  return { id, date, kind: 'novo', title: id, summary: id, body: [id] }
}

describe('novidades', () => {
  it('lista as mais recentes primeiro', () => {
    const items = [item('a', '2026-11-01'), item('b', '2026-12-02'), item('c', '2026-11-20')]
    expect(latestNews(2, items).map((news) => news.id)).toEqual(['b', 'c'])
  })

  it('marca o que é da semana', () => {
    const now = Date.parse('2026-12-08T12:00:00Z')
    expect(isThisWeek(item('a', '2026-12-02'), now)).toBe(true)
    expect(isThisWeek(item('b', '2026-12-01'), now)).toBe(false)
  })

  it('formata a data em português sem deslocar o dia', () => {
    expect(formatNewsDate('2026-12-02')).toBe('2 de dezembro de 2026')
  })

  it('monta o caminho da página e da âncora', () => {
    expect(newsPath()).toBe('/app/novidades')
    expect(newsPath('projetos')).toBe('/app/novidades#projetos')
  })

  it('tem ids únicos, datas válidas e corpo em cada novidade', () => {
    const ids = NEWS.map((news) => news.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const news of NEWS) {
      expect(news.id).toMatch(/^[a-z0-9-]+$/)
      expect(Number.isNaN(Date.parse(news.date))).toBe(false)
      expect(news.body.length).toBeGreaterThan(0)
    }
  })
})
