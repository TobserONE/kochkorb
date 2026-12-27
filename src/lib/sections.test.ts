import { describe, expect, it } from 'vitest'
import { categoryFor, sectionsByCategory } from './categorize'
import { nameKey } from './normalize'

const cats = [{ id: 'haus', name: 'Drogerie & Haushalt' }, { id: 'back', name: 'Backen & Gewürze' }, { id: 'sonst', name: 'Sonstiges' }]

describe('Vorrat nach Kategorien', () => {
  const group = (names: string[], memory: { name_key: string; category_id: string }[] = []) =>
    sectionsByCategory(names, cats, (n) => categoryFor(nameKey(n), cats, memory)).map((s) => [s.name, s.items])
  it('ordnet automatisch ein, in Haushalts-Reihenfolge, ohne leere Gruppen', () => {
    expect(group(['Mehl', 'Salz', 'Spülmittel'])).toEqual([['Drogerie & Haushalt', ['Spülmittel']], ['Backen & Gewürze', ['Mehl', 'Salz']]])
  })
  it('eigene Wahl gewinnt', () => {
    expect(group(['Salz'], [{ name_key: nameKey('Salz'), category_id: 'sonst' }])).toEqual([['Sonstiges', ['Salz']]])
  })
  it('ohne Kategorien geht nichts verloren', () => {
    expect(sectionsByCategory(['Salz'], [], () => null)).toEqual([{ id: 'none', name: 'Ohne Kategorie', items: ['Salz'] }])
  })
})
