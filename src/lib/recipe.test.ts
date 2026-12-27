import { describe, expect, it } from 'vitest'
import { importRecipeText, ingredientText, scaleIngredients } from './recipe'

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
  it('diktiert: alles in einem Absatz', () => {
    const r = importRecipeText('Pfannkuchen für vier Personen. Zutaten 250 g Mehl, 3 Eier, 0,5 l Milch, eine Zwiebel, fein gewürfelt, Salz und Pfeffer. Zubereitung: Alles gut verrühren. Den Teig 10 Minuten ruhen lassen. In der Pfanne backen.')
    expect(r.title).toBe('Pfannkuchen')
    expect(r.servings).toBe(4)
    expect(r.ingredients.map((i) => i.name)).toEqual(['Mehl', 'Eier', 'Milch', 'Zwiebel', 'Salz', 'Pfeffer'])
    expect(r.ingredients[2]).toMatchObject({ amount: 0.5, unit: 'l' })
    expect(r.ingredients[3].note).toBe('fein gewürfelt')
    expect(r.steps).toEqual(['Alles gut verrühren.', 'Den Teig 10 Minuten ruhen lassen.', 'In der Pfanne backen.'])
  })
  it('diktiert: „Zutaten für 2 Personen“ und ohne Zubereitung', () => {
    const r = importRecipeText('Tomatensalat Zutaten für 2 Personen 500 g Tomaten und 1 Zwiebel')
    expect(r).toMatchObject({ title: 'Tomatensalat', servings: 2, steps: [] })
    expect(r.ingredients.map((i) => i.name)).toEqual(['Tomaten', 'Zwiebel'])
  })
})
