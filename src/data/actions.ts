// Alle Änderungen an der Liste laufen hier durch – lokal sofort, Sync danach.
import { categoryFor } from '../lib/categorize'
import type { Group } from '../lib/merge'
import { displayName, nameKey } from '../lib/normalize'
import { parseLine, type ParsedLine } from '../lib/parse'
import { db } from './db'
import { engine } from './session'
import type { Basic, Category, ListEntry } from './types'
import { cleanSynonyms } from '../lib/basics'
import { reorder } from '../lib/reorder'

export interface Ctx {
  householdId: string
  userId: string
}

const nowIso = () => new Date().toISOString()

export function newEntry(ctx: Ctx, p: ParsedLine & { category_id: string | null }, extra: Partial<ListEntry> = {}): ListEntry {
  return {
    id: crypto.randomUUID(),
    household_id: ctx.householdId,
    name: p.name,
    name_key: nameKey(p.name),
    amount: p.amount,
    unit: p.unit,
    category_id: p.category_id,
    recipe_id: null,
    recipe_title: null,
    basic_id: null,
    checked_at: null,
    checked_by: null,
    created_by: ctx.userId,
    client_ts: 0,
    srv: 0,
    deleted: false,
    created_at: nowIso(),
    ...extra,
  }
}

async function categoryForKey(ctx: Ctx, key: string, unit?: string | null) {
  const [cats, mem] = await Promise.all([
    db.categories.where('household_id').equals(ctx.householdId).toArray(),
    db.category_memory.where('household_id').equals(ctx.householdId).toArray(),
  ])
  return categoryFor(key, cats, mem, unit)
}

/** Schnelleingabe: "500 g Hack" → Eintrag. Liefert den Eintrag oder null. */
export async function addFromText(ctx: Ctx, text: string): Promise<ListEntry | null> {
  const p = parseLine(text)
  if (!p.name) return null
  const cat = await categoryForKey(ctx, nameKey(p.name), p.unit)
  const e = newEntry(ctx, { ...p, category_id: cat })
  await engine.write('list_entries', [e])
  return e
}

export async function addEntries(ctx: Ctx, items: (ParsedLine & Partial<ListEntry>)[]) {
  const rows: ListEntry[] = []
  for (const it of items) {
    const cat = it.category_id ?? (await categoryForKey(ctx, nameKey(it.name), it.unit))
    rows.push(newEntry(ctx, { ...it, category_id: cat }, it))
  }
  await engine.write('list_entries', rows)
}

/** Rezept → Liste (S10). Gibt eine Rückgängig-Funktion zurück. */
export async function addRecipeToList(
  ctx: Ctx,
  recipe: { id: string | null; title: string },
  items: { amount: number | null; unit: string | null; name: string; basicId: string | null }[],
) {
  const rows: ListEntry[] = []
  for (const it of items) {
    const name = displayName(it.name)
    if (!name) continue
    const cat = await categoryForKey(ctx, nameKey(name), it.unit)
    rows.push(newEntry(ctx, { amount: it.amount, unit: it.unit, name, note: null, category_id: cat }, {
      recipe_id: recipe.id, recipe_title: recipe.title, basic_id: it.basicId,
    }))
  }
  await engine.write('list_entries', rows)
  return {
    count: rows.length,
    undo: async () => {
      const fresh = await db.list_entries.bulkGet(rows.map((r) => r.id))
      await engine.write('list_entries', fresh.filter(Boolean).map((e) => ({ ...e!, deleted: true })))
    },
  }
}

export async function setChecked(ctx: Ctx, group: Group<ListEntry>, checked: boolean) {
  const at = checked ? nowIso() : null
  await engine.write(
    'list_entries',
    group.entries.map((e) => ({ ...e, checked_at: at, checked_by: checked ? ctx.userId : null })),
  )
}

/** Löschen; gibt eine Rückgängig-Funktion zurück. */
export async function deleteGroup(group: Group<ListEntry>) {
  await engine.write('list_entries', group.entries.map((e) => ({ ...e, deleted: true })))
  return async () => {
    const fresh = await db.list_entries.bulkGet(group.entries.map((e) => e.id))
    await engine.write('list_entries', fresh.filter(Boolean).map((e) => ({ ...e!, deleted: false })))
  }
}

export interface EditInput {
  name: string
  quantity: string // "500 g" | "" – leer = ohne Menge
  quantityChanged: boolean
  categoryId: string | null
}

export async function editGroup(ctx: Ctx, group: Group<ListEntry>, input: EditInput) {
  const name = displayName(input.name)
  if (!name) return
  const key = nameKey(name)
  const rows: ListEntry[] = []
  if (input.quantityChanged && group.entries.length > 0) {
    // Menge neu gesetzt: alle Teile ersetzen durch einen manuellen Teil
    const q = parseLine(`${input.quantity} x`)
    const hasQty = input.quantity.trim() !== ''
    for (const e of group.entries) rows.push({ ...e, deleted: true })
    rows.push(
      newEntry(ctx, {
        amount: hasQty ? q.amount : null,
        unit: hasQty ? q.unit : null,
        name,
        note: null,
        category_id: input.categoryId,
      }, { basic_id: group.basicId }),
    )
  } else {
    for (const e of group.entries) rows.push({ ...e, name, name_key: key, category_id: input.categoryId })
  }
  await engine.write('list_entries', rows)
  if (input.categoryId && input.categoryId !== group.categoryId) {
    await learnCategory(ctx, key, input.categoryId)
  }
}

export async function learnCategory(ctx: Ctx, key: string, categoryId: string) {
  await engine.write('category_memory', [{
    household_id: ctx.householdId, name_key: key, category_id: categoryId,
    client_ts: 0, srv: 0, deleted: false, created_at: nowIso(),
  }])
}

/** "Einkauf abschließen": alle abgehakten Einträge wegräumen. */
export async function finishShopping(entries: ListEntry[]) {
  const done = entries.filter((e) => e.checked_at && !e.deleted)
  await engine.write('list_entries', done.map((e) => ({ ...e, deleted: true })))
  return done.length
}

export async function moveCategory(categories: Category[], id: string, dir: -1 | 1) {
  const sorted = [...categories].filter((c) => !c.deleted).sort((a, b) => a.sort_order - b.sort_order)
  const i = sorted.findIndex((c) => c.id === id)
  await reorderCategories(sorted, i, i + dir)
}

/** Kategorie von Position `from` nach `to` schieben (Ziehen oder Pfeiltasten). */
export async function reorderCategories(sorted: Category[], from: number, to: number) {
  if (from < 0 || to < 0 || from >= sorted.length || to >= sorted.length || from === to) return
  const next = reorder(sorted, from, to)
  // Nur geänderte Zeilen schreiben
  const changed = next.map((c, k) => ({ ...c, sort_order: (k + 1) * 10 })).filter((c, k) => c.sort_order !== next[k].sort_order)
  await engine.write('categories', changed)
}

export async function renameCategory(c: Category, name: string) {
  const n = name.trim()
  if (n) await engine.write('categories', [{ ...c, name: n }])
}

export async function addCategory(ctx: Ctx, categories: Category[], name: string) {
  const n = name.trim()
  if (!n) return
  const max = Math.max(0, ...categories.filter((c) => !c.deleted).map((c) => c.sort_order))
  await engine.write('categories', [{
    id: crypto.randomUUID(), household_id: ctx.householdId, name: n, sort_order: max + 10,
    client_ts: 0, srv: 0, deleted: false, created_at: nowIso(),
  }])
}

// ------------------------------------------------------------------ Vorrat (S11/S12)
/** „Ist leer“: Basic auf die Liste. Rückgängig-Funktion zurück. */
export async function markBasicEmpty(ctx: Ctx, basic: Basic) {
  const cat = await categoryForKey(ctx, nameKey(basic.name))
  const e = newEntry(ctx, { amount: null, unit: null, name: basic.name, note: null, category_id: cat }, { basic_id: basic.id })
  await engine.write('list_entries', [e])
  return async () => {
    const fresh = await db.list_entries.get(e.id)
    if (fresh) await engine.write('list_entries', [{ ...fresh, deleted: true }])
  }
}

/** „Doch noch da“: offene Einträge zu diesem Basic von der Liste nehmen. */
export async function markBasicAvailable(entries: ListEntry[]) {
  await engine.write('list_entries', entries.map((e) => ({ ...e, deleted: true })))
  return async () => {
    const fresh = await db.list_entries.bulkGet(entries.map((e) => e.id))
    await engine.write('list_entries', fresh.filter(Boolean).map((e) => ({ ...e!, deleted: false })))
  }
}

export async function saveBasic(ctx: Ctx, input: { name: string; synonyms: string[]; categoryId?: string | null }, existing?: Basic) {
  const name = displayName(input.name)
  if (!name) return
  const row: Basic = {
    ...(existing ?? { id: crypto.randomUUID(), household_id: ctx.householdId, client_ts: 0, srv: 0, deleted: false, created_at: nowIso() }),
    name, synonyms: cleanSynonyms(name, input.synonyms),
  }
  await engine.write('basics', [row])
  // Kategorie hängt am Namen (wie bei der Liste) und gilt damit für Vorrat und Einkaufsliste
  if (input.categoryId && input.categoryId !== (await categoryForKey(ctx, nameKey(name)))) {
    await learnCategory(ctx, nameKey(name), input.categoryId)
  }
}

export async function deleteBasic(basic: Basic) {
  await engine.write('basics', [{ ...basic, deleted: true }])
  return async () => { await engine.write('basics', [{ ...basic, deleted: false }]) }
}
