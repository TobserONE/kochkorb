// Zusammenführen offener Listeneinträge mit gleichem name_key – nur in der Anzeige.
// Regeln (abgestimmt):
//  1 gleiche Einheit addieren · 2 g/kg und ml/l umrechnen · 3 sonst "2 Stück + 100 g"
//  4 gleich = gleicher name_key · 5 abgehakte Einträge nie zusammenführen
//  6 Herkunft je Rezept aufschlüsseln

import { formatQuantity, fromBase, sumKey, toBase } from './units'

export interface EntryLike {
  id: string
  name: string
  name_key: string
  amount: number | null
  unit: string | null
  category_id: string | null
  recipe_id: string | null
  recipe_title: string | null
  basic_id: string | null
  checked_at: string | null
  deleted: boolean
  created_at: string
}

export interface Group<E extends EntryLike = EntryLike> {
  key: string // name_key (offen) bzw. id (abgehakt)
  name: string
  entries: E[]
  quantities: { amount: number | null; unit: string | null }[]
  quantityText: string
  recipes: { id: string | null; title: string }[]
  categoryId: string | null
  basicId: string | null
  checked: boolean
}

export function sumQuantities(entries: Pick<EntryLike, 'amount' | 'unit'>[]) {
  const sums = new Map<string, number>()
  const order: string[] = []
  for (const e of entries) {
    if (e.amount == null) continue
    const k = sumKey(e.unit)
    if (!sums.has(k)) order.push(k)
    sums.set(k, (sums.get(k) ?? 0) + toBase(e.amount, e.unit))
  }
  return order.map((k) => fromBase(sums.get(k)!, k))
}

function buildGroup<E extends EntryLike>(key: string, entries: E[], checked: boolean): Group<E> {
  const sorted = [...entries].sort((a, b) => a.created_at.localeCompare(b.created_at))
  const quantities = sumQuantities(sorted)
  const seen = new Set<string>()
  const recipes: Group['recipes'] = []
  for (const e of sorted) {
    if (!e.recipe_title) continue
    const k = e.recipe_id ?? e.recipe_title
    if (seen.has(k)) continue
    seen.add(k)
    recipes.push({ id: e.recipe_id, title: e.recipe_title })
  }
  return {
    key,
    name: sorted[0].name,
    entries: sorted,
    quantities,
    quantityText: quantities.map((q) => formatQuantity(q.amount, q.unit)).join(' + '),
    recipes,
    categoryId: sorted.find((e) => e.category_id)?.category_id ?? null,
    basicId: sorted.find((e) => e.basic_id)?.basic_id ?? null,
    checked,
  }
}

export function groupEntries<E extends EntryLike>(entries: E[]): { open: Group<E>[]; checked: Group<E>[] } {
  const live = entries.filter((e) => !e.deleted)
  const openMap = new Map<string, E[]>()
  for (const e of live) {
    if (e.checked_at) continue
    const list = openMap.get(e.name_key)
    if (list) list.push(e)
    else openMap.set(e.name_key, [e])
  }
  const open = [...openMap.entries()].map(([k, es]) => buildGroup(k, es, false))
  // Abgehakte bleiben einzeln (Regel 5) – aber was zusammen abgehakt wurde,
  // erscheint zusammen: gruppiert nach name_key + Abhak-Zeitpunkt.
  const checkedMap = new Map<string, E[]>()
  for (const e of live) {
    if (!e.checked_at) continue
    const k = `${e.name_key}@${e.checked_at}`
    const list = checkedMap.get(k)
    if (list) list.push(e)
    else checkedMap.set(k, [e])
  }
  const checked = [...checkedMap.entries()]
    .map(([k, es]) => buildGroup(k, es, true))
    .sort((a, b) => (b.entries[0].checked_at ?? '').localeCompare(a.entries[0].checked_at ?? ''))
  open.sort((a, b) => a.name.localeCompare(b.name, 'de'))
  return { open, checked }
}

/** Aufschlüsselung für das Bearbeiten-Sheet: je Rezept bzw. "manuell". */
export function breakdown(group: Group): { label: string; quantity: string }[] {
  const by = new Map<string, EntryLike[]>()
  for (const e of group.entries) {
    const label = e.recipe_title ?? 'Manuell'
    const l = by.get(label)
    if (l) l.push(e)
    else by.set(label, [e])
  }
  return [...by.entries()].map(([label, es]) => ({
    label,
    quantity: sumQuantities(es).map((q) => formatQuantity(q.amount, q.unit)).join(' + '),
  }))
}
