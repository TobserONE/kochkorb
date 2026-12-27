// Rezept-Hilfen: Portionen umrechnen, Text-Import, Diktat.
import { parseIngredientBlock, type ParsedLine } from './parse'
import { formatQuantity } from './units'

export interface Ingredient {
  amount: number | null
  unit: string | null
  name: string
  note: string | null
}

/** Menge sinnvoll runden: Stückzahlen auf ¼, g/ml auf ganze Zahlen. */
function roundAmount(a: number, unit: string | null) {
  if (unit === 'g' || unit === 'ml') return a >= 10 ? Math.round(a) : Math.round(a * 10) / 10
  if (unit === 'kg' || unit === 'l') return Math.round(a * 100) / 100
  return Math.max(0.25, Math.round(a * 4) / 4)
}

export function scaleIngredients(list: Ingredient[], from: number, to: number): Ingredient[] {
  const f = from > 0 ? to / from : 1
  return list.map((i) => ({ ...i, amount: i.amount == null ? null : roundAmount(i.amount * f, i.unit) }))
}

export function ingredientText(i: Ingredient) {
  const q = formatQuantity(i.amount, i.unit)
  return [q, i.name].filter(Boolean).join(' ') + (i.note ? ` (${i.note})` : '')
}

/** Zutat als Eingabezeile, die parseLine wieder genauso versteht ("500 g Mehl, gesiebt"). */
export function ingredientLine(i: Ingredient) {
  return [formatQuantity(i.amount, i.unit), i.name].filter(Boolean).join(' ') + (i.note ? `, ${i.note}` : '')
}

// ------------------------------------------------------------------ Diktat
const WORD_NUM = 'ein|eine|einen|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|zwölf'
const DIGIT: Record<string, string> = { ein: '1', eine: '1', einen: '1', zwei: '2', drei: '3', vier: '4', fünf: '5', sechs: '6', sieben: '7', acht: '8', neun: '9', zehn: '10', zwölf: '12' }
const D_PORTION = new RegExp(String.raw`(?<![\p{L}\d])(?:für\s+)?(\d+|${WORD_NUM})\s+(Personen|Person|Portionen|Portion)(?!\p{L})[.,:]?`, 'iu')
const D_ING = /(?<!\p{L})(?:die\s+)?zutaten(?!\p{L})(?:\s+sind)?\s*[:.,]?/iu
const D_STEP = /(?<!\p{L})(?:die\s+)?(?:zubereitung|anleitung)(?!\p{L})\s*[:.,]?/iu
/** "Zwiebel, fein gewürfelt" gehört zusammen, "3 Eier, Salz" nicht. */
const D_NOTE = /^(?:(?:fein|grob|klein|frisch|in\s+\p{L}+)\s+)*(?:ge\p{L}+(?:t|en)|\p{L}+geschnitten|zerdrückt|zerkleinert|püriert|optional)$/iu

/**
 * Diktierter Text kommt als ein einziger Absatz ohne Zeilenumbrüche. Steht darin das Wort
 * „Zutaten“, wird er in die Zeilenform gebracht, die importRecipeText versteht.
 */
export function splitDictation(text: string): string {
  if (text.split(/\r?\n/).filter((l) => l.trim()).length > 3) return text
  let flat = text.replace(/\s+/g, ' ').trim()
  const ing = flat.match(D_ING)
  if (!ing) return text
  let portion = ''
  flat = flat.replace(D_PORTION, (_, n: string) => { portion = `${DIGIT[n.toLowerCase()] ?? n} Portionen`; return ' ' })
  const at = flat.search(D_ING)
  const head = flat.slice(0, at).replace(/[\s.,:]+$/, '').trim()
  const rest = flat.slice(at).replace(D_ING, '').trim()
  const st = rest.search(D_STEP)
  const ingPart = st < 0 ? rest : rest.slice(0, st)
  const stepPart = st < 0 ? '' : rest.slice(st).replace(D_STEP, '').trim()

  const items: string[] = []
  for (const part of ingPart.split(/,\s+|\.\s+|\s+und\s+/i)) {
    const t = part.replace(/[\s.,]+$/, '').trim()
    if (!t) continue
    if (items.length && D_NOTE.test(t)) items[items.length - 1] += `, ${t}`
    else items.push(t)
  }
  const steps = stepPart.split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ])/).map((x) => x.trim()).filter(Boolean)
  return [head, portion, 'Zutaten', ...items, ...(steps.length ? ['Zubereitung', ...steps] : [])].filter(Boolean).join('\n')
}

// ------------------------------------------------------------------ Text-Import
export interface ImportedRecipe {
  title: string | null
  servings: number | null
  ingredients: ParsedLine[]
  steps: string[]
}

const ING_HEAD = /^(zutaten|einkaufsliste)\b.*$/i
const STEP_HEAD = /^(zubereitung|anleitung|so geht'?s|schritte|arbeitszeit|zubereitungsschritte)\b.*$/i
const PORTION = /(?:für|zutaten für)?\s*(\d+)\s*(portionen|personen|portion|person|stück)/i

/**
 * Zerlegt ein kopiertes Rezept. Erkennt Überschriften "Zutaten" / "Zubereitung";
 * fehlen sie, gelten Zeilen mit Mengenangabe am Anfang als Zutaten.
 */
export function importRecipeText(text: string): ImportedRecipe {
  const lines = splitDictation(text).split(/\r?\n/).map((l) => l.trim())
  let title: string | null = null
  let servings: number | null = null
  const ingLines: string[] = []
  const stepLines: string[] = []
  let mode: 'head' | 'ing' | 'step' = 'head'

  for (const line of lines) {
    if (!line) continue
    const p = line.match(PORTION)
    if (p && line.length < 40) { servings = Number(p[1]); if (mode === 'head') continue }
    if (ING_HEAD.test(line)) { mode = 'ing'; continue }
    if (STEP_HEAD.test(line)) { mode = 'step'; continue }
    if (mode === 'head') {
      const parsed = parseIngredientBlock(line)[0]
      if (!title && (!parsed || parsed.amount == null) && line.length <= 80) { title = line; continue }
      mode = 'ing'
    }
    if (mode === 'ing') {
      // Lange Sätze ohne Menge sind wohl schon die Zubereitung
      const parsed = parseIngredientBlock(line)[0]
      if (line.length > 90 && (!parsed || parsed.amount == null)) { mode = 'step'; stepLines.push(line); continue }
      ingLines.push(line)
    } else {
      stepLines.push(line)
    }
  }

  const steps = stepLines
    .map((s) => s.replace(/^(schritt\s*)?\d+[.):]\s*/i, '').trim())
    .filter((s) => s.length > 1)
  return { title, servings, ingredients: parseIngredientBlock(ingLines.join('\n')), steps }
}
