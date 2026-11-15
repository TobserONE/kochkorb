// Rezept-Hilfen: API-Zutaten normalisieren, Portionen umrechnen, Text-Import.
import { displayName } from './normalize'
import { parseIngredientBlock, type ParsedLine } from './parse'
import { formatQuantity, parseUnit } from './units'

export interface Ingredient {
  amount: number | null
  unit: string | null
  name: string
  note: string | null
}

/** Größenangaben aus Spoonacular sind keine Einheit ("2 large eggs" → 2 Eier). */
const SIZE_WORDS = new Set(['large', 'medium', 'small', 'extra large', 'serving', 'servings', ''])

export function fromApiIngredient(raw: { amount: number | null; unit_raw: string; name: string }): Ingredient {
  const u = (raw.unit_raw ?? '').trim()
  const unit = parseUnit(u) ?? parseUnit(u.replace(/s$/i, ''))
  let amount = raw.amount != null && raw.amount > 0 ? raw.amount : null
  let note: string | null = null
  if (!unit && !SIZE_WORDS.has(u.toLowerCase())) note = u || null // unbekannte Einheit nicht verlieren
  if (u.toLowerCase() === 'serving' || u.toLowerCase() === 'servings') amount = null
  return { amount, unit, name: displayName(raw.name), note }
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
  const lines = text.split(/\r?\n/).map((l) => l.trim())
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
