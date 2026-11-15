import { describe, expect, test } from 'vitest'
import { buildPreview, matchBasic } from './toList'

const basics = [
  { id: 'salz', name: 'Salz', synonyms: ['Meersalz', 'Salz und Pfeffer'] },
  { id: 'oel', name: 'Öl', synonyms: ['Olivenöl', 'Rapsöl'] },
  { id: 'bruehe', name: 'Brühe', synonyms: ['Gemüsebrühe'] },
  { id: 'paprika', name: 'Paprikapulver', synonyms: ['Paprika edelsüß'] },
  { id: 'weg', name: 'Zimt', synonyms: [], deleted: true },
]
const ing = (name: string, amount: number | null = null, unit: string | null = null) => ({ name, amount, unit, note: null })
const entry = (name_key: string, amount: number | null, unit: string | null, extra = {}) =>
  ({ name_key, amount, unit, checked_at: null, deleted: false, ...extra })

describe('matchBasic', () => {
  test('Name und Synonyme', () => {
    expect(matchBasic('Salz', basics)?.id).toBe('salz')
    expect(matchBasic('Olivenöl', basics)?.id).toBe('oel')
    expect(matchBasic('Salz und Pfeffer', basics)?.id).toBe('salz')
  })
  test('zusammengesetzte Wörter', () => {
    expect(matchBasic('Sesamöl', basics)?.id).toBe('oel')
    expect(matchBasic('Hühnerbrühe', basics)?.id).toBe('bruehe')
  })
  test('kein Fehltreffer', () => {
    expect(matchBasic('Paprika', basics)).toBeNull() // Gemüse, nicht das Pulver
    expect(matchBasic('Tomaten', basics)).toBeNull()
    expect(matchBasic('Zimt', basics)).toBeNull() // gelöschtes Basic
  })
})

describe('buildPreview', () => {
  test('Basics abgewählt, Rest angehakt', () => {
    const rows = buildPreview([ing('Spaghetti', 500, 'g'), ing('Olivenöl', 2, 'EL'), ing('Salz')], basics, [])
    expect(rows.map((r) => [r.ingredient.name, r.selected, r.basic?.name ?? null])).toEqual([
      ['Spaghetti', true, null], ['Olivenöl', false, 'Öl'], ['Salz', false, 'Salz'],
    ])
  })
  test('Hinweis „steht schon auf der Liste“ mit Menge', () => {
    const rows = buildPreview([ing('Zwiebeln', 2), ing('Hackfleisch', 500, 'g'), ing('Knoblauch', 1, 'Zehe')], basics, [
      entry('zwiebel', 1, null), entry('zwiebel', 2, null), entry('hackfleisch', 200, 'g', { checked_at: '2026-01-01' }),
      entry('knoblauch', null, null),
    ])
    expect(rows.map((r) => r.onList)).toEqual(['3', null, ''])
    expect(rows.every((r) => r.selected)).toBe(true)
  })
  test('Basic unter anderem Namen schon auf der Liste', () => {
    const rows = buildPreview([ing('Olivenöl', 2, 'EL')], basics, [entry('öl', null, null)])
    expect(rows[0].onList).toBe('')
  })
})

describe('shoppingAmount', () => {
  test('Zählbares aufrunden, Rest genau', async () => {
    const { shoppingAmount } = await import('./toList')
    expect(shoppingAmount(0.75, null)).toBe(1)
    expect(shoppingAmount(1.5, 'Zehe')).toBe(2)
    expect(shoppingAmount(2, null)).toBe(2)
    expect(shoppingAmount(0.75, 'Dose')).toBe(1)
    expect(shoppingAmount(1.5, 'EL')).toBe(1.5)
    expect(shoppingAmount(375, 'g')).toBe(375)
    expect(shoppingAmount(null, null)).toBeNull()
  })
  test('Vorschau zeigt gerundete Mengen', () => {
    const rows = buildPreview([ing('Zwiebel', 0.75)], [], [])
    expect(rows[0].ingredient.amount).toBe(1)
  })
})
