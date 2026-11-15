import { describe, expect, it } from 'vitest'
import { fromApiIngredient, importRecipeText, ingredientText, scaleIngredients } from './recipe'

describe('fromApiIngredient', () => {
  it('metrische Einheiten', () => {
    expect(fromApiIngredient({ amount: 236.6, unit_raw: 'ml', name: 'milch' })).toEqual({ amount: 236.6, unit: 'ml', name: 'Milch', note: null })
    expect(fromApiIngredient({ amount: 2, unit_raw: 'Tbsps', name: 'Olivenöl' }).unit).toBe('EL')
    expect(fromApiIngredient({ amount: 1, unit_raw: 'tsp', name: 'Salz' }).unit).toBe('TL')
    expect(fromApiIngredient({ amount: 3, unit_raw: 'cloves', name: 'Knoblauch' }).unit).toBe('Zehe')
  })
  it('Größenwörter sind keine Einheit', () => {
    expect(fromApiIngredient({ amount: 2, unit_raw: 'large', name: 'Eier' })).toEqual({ amount: 2, unit: null, name: 'Eier', note: null })
    expect(fromApiIngredient({ amount: 1, unit_raw: '', name: 'Zwiebel' }).unit).toBeNull()
  })
  it('unbekannte Einheit landet in der Notiz', () => {
    expect(fromApiIngredient({ amount: 1, unit_raw: 'stalk', name: 'Sellerie' })).toEqual({ amount: 1, unit: null, name: 'Sellerie', note: 'stalk' })
  })
  it('"servings" ohne Menge', () => {
    expect(fromApiIngredient({ amount: 4, unit_raw: 'servings', name: 'Salz' }).amount).toBeNull()
  })
})

describe('scaleIngredients', () => {
  const base = [
    { amount: 500, unit: 'g', name: 'Mehl', note: null },
    { amount: 3, unit: null, name: 'Eier', note: null },
    { amount: 1, unit: 'TL', name: 'Salz', note: null },
    { amount: null, unit: null, name: 'Pfeffer', note: null },
  ]
  it('4 → 2 Portionen', () => {
    const r = scaleIngredients(base, 4, 2)
    expect(r.map((i) => i.amount)).toEqual([250, 1.5, 0.5, null])
  })
  it('4 → 6 Portionen, Stück auf ¼ gerundet', () => {
    const r = scaleIngredients(base, 4, 6)
    expect(r.map((i) => i.amount)).toEqual([750, 4.5, 1.5, null])
    expect(ingredientText(r[1])).toBe('4 ½ Eier')
  })
  it('3 → 1 Portion', () => {
    expect(scaleIngredients([{ amount: 1, unit: null, name: 'Zwiebel', note: null }], 3, 1)[0].amount).toBe(0.25)
  })
})

describe('importRecipeText', () => {
  it('mit Überschriften', () => {
    const r = importRecipeText(`Omas Pfannkuchen
Portionen: 4 Portionen
Zutaten
250 g Mehl
3 Eier
500 ml Milch
1 Prise Salz
Zubereitung
1. Mehl, Eier und Milch verrühren.
2. Teig 10 Minuten ruhen lassen.
3. In der Pfanne goldbraun backen.`)
    expect(r.title).toBe('Omas Pfannkuchen')
    expect(r.servings).toBe(4)
    expect(r.ingredients.map((i) => i.name)).toEqual(['Mehl', 'Eier', 'Milch', 'Salz'])
    expect(r.steps).toEqual(['Mehl, Eier und Milch verrühren.', 'Teig 10 Minuten ruhen lassen.', 'In der Pfanne goldbraun backen.'])
  })
  it('ohne Überschriften: Zutaten bis zum ersten langen Satz', () => {
    const r = importRecipeText(`Tomatensoße
1 Dose Tomaten
2 Zehen Knoblauch
Den Knoblauch fein hacken und in etwas Olivenöl andünsten, dann die Tomaten dazugeben und 20 Minuten köcheln lassen.`)
    expect(r.title).toBe('Tomatensoße')
    expect(r.ingredients).toHaveLength(2)
    expect(r.steps).toHaveLength(1)
  })
  it('Tabellen-Kopie (Menge und Zutat auf getrennten Zeilen)', () => {
    const r = importRecipeText(`Zutaten
200 g
Spaghetti
100 g
Speck
Zubereitung
Nudeln kochen.`)
    expect(r.ingredients.map((i) => `${i.amount} ${i.unit} ${i.name}`)).toEqual(['200 g Spaghetti', '100 g Speck'])
  })
})
