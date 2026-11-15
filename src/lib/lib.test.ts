import { describe, expect, it } from 'vitest'
import { parseIngredientBlock, parseLine } from './parse'
import { nameKey } from './normalize'
import { formatAmount, formatQuantity } from './units'
import { breakdown, groupEntries, type EntryLike } from './merge'
import { categoryFor, guessCategory } from './categorize'

describe('parseLine', () => {
  const cases: [string, number | null, string | null, string, string | null][] = [
    ['500 g Hack', 500, 'g', 'Hack', null],
    ['500g Hack', 500, 'g', 'Hack', null],
    ['1,5 kg Kartoffeln', 1.5, 'kg', 'Kartoffeln', null],
    ['½ TL Salz', 0.5, 'TL', 'Salz', null],
    ['1/2 TL Zimt', 0.5, 'TL', 'Zimt', null],
    ['1 1/2 EL Öl', 1.5, 'EL', 'Öl', null],
    ['1½ Tassen Reis', 1.5, 'Tasse', 'Reis', null],
    ['2-3 Zehen Knoblauch', 3, 'Zehe', 'Knoblauch', null],
    ['2 – 3 Zwiebeln', 3, null, 'Zwiebeln', null],
    ['2 Zwiebel(n), gewürfelt', 2, null, 'Zwiebel', 'gewürfelt'],
    ['1 Dose Tomaten (400 g)', 1, 'Dose', 'Tomaten', '400 g'],
    ['etwas Salz', null, null, 'Salz', 'etwas'],
    ['Salz und Pfeffer', null, null, 'Salz und Pfeffer', null],
    ['milch', null, null, 'Milch', null],
    ['Mehl 200 g', 200, 'g', 'Mehl', null],
    ['3 Eier', 3, null, 'Eier', null],
    ['eine Zitrone', 1, null, 'Zitrone', null],
    ['1 Pck. Backpulver', 1, 'Pck.', 'Backpulver', null],
    ['1 Prise Muskat', 1, 'Prise', 'Muskat', null],
    ['• 200 ml Sahne', 200, 'ml', 'Sahne', null],
    ['200\tg\tMehl', 200, 'g', 'Mehl', null],
    ['1 Handvoll Rucola', 1, 'Handvoll', 'Rucola', null],
    ['2 g', 2, null, 'G', null], // reine Menge ohne Name: Einheit wird nicht verschluckt
  ]
  for (const [input, amount, unit, name, note] of cases) {
    it(input, () => {
      const p = parseLine(input)
      if (amount === null) expect(p.amount).toBeNull()
      else expect(p.amount).toBeCloseTo(amount)
      expect(p.unit).toBe(unit)
      expect(p.name).toBe(name)
      expect(p.note).toBe(note)
    })
  }
})

describe('parseIngredientBlock', () => {
  it('verbindet Menge-Zeilen mit der nächsten Zeile und überspringt Überschriften', () => {
    const text = `Zutaten
Für den Teig:
500 g
Mehl
1 Würfel Hefe
250 ml Wasser (lauwarm)

Für den Belag:
1 Dose Tomaten
Salz`
    const r = parseIngredientBlock(text)
    expect(r.map((x) => [x.amount, x.unit, x.name])).toEqual([
      [500, 'g', 'Mehl'],
      [1, 'Würfel', 'Hefe'],
      [250, 'ml', 'Wasser'],
      [1, 'Dose', 'Tomaten'],
      [null, null, 'Salz'],
    ])
  })
})

describe('nameKey', () => {
  it('Einzahl/Mehrzahl gleich', () => {
    expect(nameKey('Zwiebeln')).toBe(nameKey('Zwiebel'))
    expect(nameKey('Tomaten')).toBe(nameKey('tomate'))
    expect(nameKey('Kartoffeln')).toBe(nameKey('Kartoffel'))
    expect(nameKey('Möhren')).toBe(nameKey('Möhre'))
    expect(nameKey('Äpfel')).toBe(nameKey('Apfel'))
    expect(nameKey('Eier')).toBe(nameKey('Ei'))
    expect(nameKey('Zwiebel(n)')).toBe(nameKey('Zwiebel'))
  })
  it('rote Zwiebeln bleiben getrennt von Zwiebeln', () => {
    expect(nameKey('Rote Zwiebeln')).not.toBe(nameKey('Zwiebeln'))
    expect(nameKey('Rote Zwiebeln')).toBe(nameKey('rote zwiebel'))
  })
})

describe('Formatierung', () => {
  it('deutsche Zahlen und Brüche', () => {
    expect(formatAmount(1.5, 'kg')).toBe('1,5')
    expect(formatAmount(0.5, 'TL')).toBe('½')
    expect(formatAmount(2.25, 'EL')).toBe('2 ¼')
    expect(formatAmount(333.33, 'g')).toBe('335')
    expect(formatQuantity(null, null)).toBe('')
    expect(formatQuantity(2, null)).toBe('2')
  })
})

let n = 0
function entry(p: Partial<EntryLike>): EntryLike {
  n++
  return {
    id: `e${n}`, name: 'Mehl', name_key: 'mehl', amount: null, unit: null, category_id: null,
    recipe_id: null, recipe_title: null, basic_id: null, checked_at: null, deleted: false,
    created_at: `2026-11-14T10:00:${String(n).padStart(2, '0')}Z`, ...p,
  }
}

describe('Zusammenführen', () => {
  it('Regel 1: gleiche Einheit addieren', () => {
    const { open } = groupEntries([entry({ amount: 200, unit: 'g' }), entry({ amount: 300, unit: 'g' })])
    expect(open).toHaveLength(1)
    expect(open[0].quantityText).toBe('500 g')
  })
  it('Regel 2: g + kg umrechnen', () => {
    const { open } = groupEntries([entry({ amount: 500, unit: 'g' }), entry({ amount: 1, unit: 'kg' })])
    expect(open[0].quantityText).toBe('1,5 kg')
  })
  it('Regel 2: ml + l', () => {
    const { open } = groupEntries([
      entry({ name: 'Milch', name_key: 'milch', amount: 250, unit: 'ml' }),
      entry({ name: 'Milch', name_key: 'milch', amount: 1, unit: 'l' }),
    ])
    expect(open[0].quantityText).toBe('1,25 l')
  })
  it('Regel 3: nicht umrechenbar → beide Mengen', () => {
    const { open } = groupEntries([
      entry({ name: 'Zwiebeln', name_key: 'zwiebel', amount: 2, unit: null }),
      entry({ name: 'Zwiebel', name_key: 'zwiebel', amount: 100, unit: 'g' }),
    ])
    expect(open).toHaveLength(1)
    expect(open[0].quantityText).toBe('2 + 100 g')
  })
  it('Einträge ohne Menge verschwinden nicht', () => {
    const { open } = groupEntries([entry({ name: 'Salz', name_key: 'salz' })])
    expect(open[0].quantityText).toBe('')
    expect(open[0].name).toBe('Salz')
  })
  it('Regel 5: abgehakte werden nicht zusammengeführt', () => {
    const { open, checked } = groupEntries([
      entry({ amount: 200, unit: 'g', checked_at: '2026-11-14T11:00:00Z' }),
      entry({ amount: 300, unit: 'g' }),
    ])
    expect(open).toHaveLength(1)
    expect(open[0].quantityText).toBe('300 g')
    expect(checked).toHaveLength(1)
  })
  it('gelöschte zählen nicht', () => {
    const { open } = groupEntries([entry({ amount: 200, unit: 'g', deleted: true }), entry({ amount: 300, unit: 'g' })])
    expect(open[0].quantityText).toBe('300 g')
  })
  it('Regel 6: Herkunft und Aufschlüsselung', () => {
    const { open } = groupEntries([
      entry({ amount: 300, unit: 'g', recipe_id: 'r1', recipe_title: 'Pizza' }),
      entry({ amount: 200, unit: 'g', recipe_id: 'r2', recipe_title: 'Pfannkuchen' }),
      entry({ amount: 100, unit: 'g' }),
    ])
    expect(open[0].recipes.map((r) => r.title)).toEqual(['Pizza', 'Pfannkuchen'])
    expect(breakdown(open[0])).toEqual([
      { label: 'Pizza', quantity: '300 g' },
      { label: 'Pfannkuchen', quantity: '200 g' },
      { label: 'Manuell', quantity: '100 g' },
    ])
  })
})

describe('Kategorien', () => {
  it('Wörterbuch und Komposita', () => {
    expect(guessCategory(nameKey('Milch'))).toBe('Kühlregal')
    expect(guessCategory(nameKey('Äpfel'))).toBe('Obst & Gemüse')
    expect(guessCategory(nameKey('Zwiebeln'))).toBe('Obst & Gemüse')
    expect(guessCategory(nameKey('Vollkornbrot'))).toBe('Brot & Backwaren')
    expect(guessCategory(nameKey('Dinkelvollkornbrot'))).toBe('Brot & Backwaren')
    expect(guessCategory(nameKey('Spaghetti'))).toBe('Nudeln, Reis & Konserven')
    expect(guessCategory(nameKey('Klopapier'))).toBe('Drogerie & Haushalt')
    expect(guessCategory(nameKey('Meersalz'))).toBe('Backen & Gewürze')
    expect(guessCategory(nameKey('Gummibärchen'))).toBe('Süßes & Snacks')
    expect(guessCategory(nameKey('Hackfleisch'))).toBe('Fleisch & Fisch')
    expect(guessCategory(nameKey('Quatschwort'))).toBe('Sonstiges')
  })
  it('Gedächtnis schlägt Wörterbuch', () => {
    const cats = [{ id: 'k', name: 'Kühlregal' }, { id: 's', name: 'Sonstiges' }, { id: 'g', name: 'Getränke' }]
    expect(categoryFor('milch', cats, [])).toBe('k')
    expect(categoryFor('milch', cats, [{ name_key: 'milch', category_id: 'g' }])).toBe('g')
    expect(categoryFor('quatsch', cats, [])).toBe('s')
  })
})

it('Dose/Glas → Konserven, gelernte Kategorie gewinnt', async () => {
  const { categoryFor } = await import('./categorize')
  const cats = [{ id: 'g', name: 'Obst & Gemüse', deleted: false }, { id: 'k', name: 'Nudeln, Reis & Konserven', deleted: false }, { id: 's', name: 'Sonstiges', deleted: false }] as never[]
  expect(categoryFor('tomate', cats, [])).toBe('g')
  expect(categoryFor('tomate', cats, [], 'Dose')).toBe('k')
  expect(categoryFor('tomate', cats, [{ name_key: 'tomate', category_id: 'g', deleted: false }] as never[], 'Dose')).toBe('g')
})
