import { describe, expect, it } from 'vitest'
import { parseIngredientBlock } from './parse'
import { claudeInstructions, draftFromText, parseRecipeLink } from './recipeLink'

const URL_BASE = 'https://example.test/kochkorb/'

describe('Rezept-Link', () => {
  it('Beispiel aus der Claude-Anleitung wird vollständig erkannt', () => {
    const example = claudeInstructions(URL_BASE).split('\n').at(-1)!
    const d = parseRecipeLink(example)!
    expect(d).toMatchObject({ title: 'Pfannkuchen', servings: 4, minutes: 30, sourceUrl: null })
    expect(parseIngredientBlock(d.ingredientText).map((i) => [i.amount, i.unit, i.name])).toEqual([
      [250, 'g', 'Mehl'], [3, null, 'Eier'], [500, 'ml', 'Milch'], [1, 'Prise', 'Salz'],
    ])
    expect(d.stepText.split('\n\n')).toEqual(['Alles verrühren.', '10 Minuten ruhen lassen.', 'Goldbraun backen.'])
  })
  it('unkodierter Trenner, Sonderzeichen und kaputte Zahlen', () => {
    const d = parseRecipeLink(`${URL_BASE}#/rezept?name=Mac%20%26%20Cheese&portionen=viele&zutaten=1%20Dose%20Mais|Salz`)!
    expect(d).toMatchObject({ title: 'Mac & Cheese', servings: null, ingredientText: '1 Dose Mais\nSalz' })
  })
  it('nur Web-Adressen als Quelle', () => {
    expect(parseRecipeLink('#/rezept?zutaten=Salz&quelle=javascript%3Aalert(1)')!.sourceUrl).toBeNull()
    expect(parseRecipeLink('#/rezept?zutaten=Salz&quelle=https%3A%2F%2Fexample.test%2Fa')!.sourceUrl).toBe('https://example.test/a')
  })
  it('leere oder fremde Links ergeben nichts', () => {
    expect(parseRecipeLink('#/rezept?name=Nur%20Name')).toBeNull()
    expect(parseRecipeLink('#/einladung/ABCD1234')).toBeNull()
  })
  it('Eingabefeld versteht Link und Text', () => {
    expect(draftFromText(`Hier: ${URL_BASE}#/rezept?name=Tee&zutaten=1%20l%20Wasser`).title).toBe('Tee')
    expect(draftFromText('Tee\nZutaten\n1 l Wasser\nZubereitung\nKochen.')).toMatchObject({ title: 'Tee', ingredientText: '1 l Wasser', stepText: 'Kochen.' })
  })
})
