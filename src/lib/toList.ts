// Rezept → Liste: Vorschau-Zeilen bauen (S10).
// Regeln: Basics (Salz, Öl …) landen in einer eigenen, abgewählten Gruppe.
// Steht etwas schon offen auf der Liste, gibt es einen Hinweis – angehakt bleibt es trotzdem,
// denn zwei Rezepte brauchen oft beide Zwiebeln.

import { sumQuantities } from './merge'
import { nameKey } from './normalize'
import { formatQuantity } from './units'

export interface IngredientLike { amount: number | null; unit: string | null; name: string; note?: string | null }
export interface BasicLike { id: string; name: string; synonyms: string[]; deleted?: boolean }
export interface OpenEntryLike { name_key: string; amount: number | null; unit: string | null; checked_at: string | null; deleted: boolean }

export interface PreviewRow<I extends IngredientLike = IngredientLike> {
  index: number
  ingredient: I
  key: string
  basic: { id: string; name: string } | null
  onList: string | null // "500 g" | "" (ohne Menge) | null = nicht auf der Liste
  selected: boolean
}

/** Findet das passende Basic: exakter Name/Synonym oder zusammengesetztes Wort („Rapsöl“ → Öl). */
export function matchBasic<B extends BasicLike>(name: string, basics: B[]): B | null {
  const key = nameKey(name)
  if (!key) return null
  const live = basics.filter((b) => !b.deleted)
  for (const b of live) {
    if ([b.name, ...b.synonyms].some((s) => nameKey(s) === key)) return b
  }
  const last = key.split(' ').pop()!
  for (const b of live) {
    const bk = nameKey(b.name)
    if (bk.length >= 2 && !bk.includes(' ') && last !== bk && last.endsWith(bk)) return b
  }
  return null
}

// Was man nur ganz kaufen kann: ¾ Zwiebel → 1 Zwiebel, 1 ½ Zehen → 2 Zehen. EL/TL und Gewichte bleiben genau.
const WHOLE_UNITS = new Set(['Stück', 'Dose', 'Glas', 'Pck.', 'Becher', 'Zehe', 'Bund', 'Kopf', 'Knolle', 'Stange', 'Flasche', 'Tüte', 'Würfel'])
export function shoppingAmount(amount: number | null, unit: string | null): number | null {
  if (amount == null) return null
  if (unit == null || WHOLE_UNITS.has(unit)) return Math.max(1, Math.ceil(amount - 0.01))
  return amount
}

export function buildPreview<I extends IngredientLike>(ingredients: I[], basics: BasicLike[], entries: OpenEntryLike[]): PreviewRow<I>[] {
  const open = new Map<string, OpenEntryLike[]>()
  for (const e of entries) {
    if (e.deleted || e.checked_at) continue
    const l = open.get(e.name_key)
    if (l) l.push(e)
    else open.set(e.name_key, [e])
  }
  return ingredients.map((orig, index) => {
    const ingredient = { ...orig, amount: shoppingAmount(orig.amount, orig.unit) }
    const key = nameKey(ingredient.name)
    const b = matchBasic(ingredient.name, basics)
    const there = open.get(key) ?? (b ? findBasicOnList(b, open) : undefined)
    const onList = there ? sumQuantities(there).map((q) => formatQuantity(q.amount, q.unit)).join(' + ') : null
    return { index, ingredient, key, basic: b ? { id: b.id, name: b.name } : null, onList, selected: !b }
  })
}

function findBasicOnList(b: BasicLike, open: Map<string, OpenEntryLike[]>) {
  for (const s of [b.name, ...b.synonyms]) {
    const hit = open.get(nameKey(s))
    if (hit) return hit
  }
  return undefined
}
