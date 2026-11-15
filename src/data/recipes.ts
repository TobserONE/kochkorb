// Rezepte: Spoonacular über die Edge Function, eigene Rezepte und Favoriten lokal + Sync.
import { fromApiIngredient, type Ingredient } from '../lib/recipe'
import { fahrenheitToCelsius } from '../lib/temperature'
import type { Ctx } from './actions'
import { db } from './db'
import { engine } from './session'
import { sb } from './supabase'
import type { Recipe } from './types'

export interface SearchHit { id: number; title: string; image: string | null }

/** Einheitliche Sicht auf ein Rezept – egal ob API, Favorit oder eigenes. */
export interface RecipeView {
  key: string // "api:123" | "local:<uuid>"
  localId: string | null
  source: 'eigen' | 'spoonacular'
  externalId: string | null
  title: string
  image: string | null // URL (API) – eigene Fotos über imagePath
  imagePath: string | null
  servings: number
  readyMinutes: number | null
  ingredients: Ingredient[]
  steps: string[]
  sourceUrl: string | null
  attribution: string | null
  favorite: boolean
}

export class RecipeLimitError extends Error {
  constructor() { super('Das Tageslimit für die Rezeptsuche ist erreicht. Morgen geht’s weiter – Favoriten und eigene Rezepte funktionieren trotzdem.') }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  if (!navigator.onLine) throw new Error('Für die Rezeptsuche brauchst du Internet. Favoriten und eigene Rezepte gehen auch offline.')
  const { data, error } = await sb().functions.invoke('recipes', { body })
  if (error) {
    const status = (error as { context?: Response }).context?.status
    if (status === 429) throw new RecipeLimitError()
    let msg = error.message
    try { msg = (await (error as { context: Response }).context.json()).error ?? msg } catch { /* egal */ }
    throw new Error(`Rezeptsuche gerade nicht möglich (${msg}).`)
  }
  return data as T
}

const searchCache = new Map<string, { results: SearchHit[]; total: number }>()
export async function searchRecipes(q: string, offset = 0) {
  const k = `${q.trim().toLowerCase()}|${offset}`
  if (searchCache.has(k)) return searchCache.get(k)!
  const r = await call<{ results: SearchHit[]; total: number }>({ action: 'search', q, offset })
  searchCache.set(k, r)
  return r
}

interface ApiRecipe {
  external_id: string; title: string; image_url: string | null; servings: number; ready_minutes: number | null
  ingredients: { amount: number | null; unit_raw: string; name: string }[]; steps: string[]
  source_url: string | null; attribution: string | null
}
const detailCache = new Map<number, RecipeView>()
export async function loadApiRecipe(id: number): Promise<RecipeView> {
  if (detailCache.has(id)) return detailCache.get(id)!
  const { recipe: r } = await call<{ recipe: ApiRecipe }>({ action: 'detail', id })
  const view: RecipeView = {
    key: `api:${id}`, localId: null, source: 'spoonacular', externalId: r.external_id, title: r.title,
    image: r.image_url, imagePath: null, servings: r.servings, readyMinutes: r.ready_minutes,
    ingredients: r.ingredients.map(fromApiIngredient), steps: r.steps.map(fahrenheitToCelsius), sourceUrl: r.source_url,
    attribution: r.attribution, favorite: false,
  }
  detailCache.set(id, view)
  return view
}

export function viewFromLocal(r: Recipe): RecipeView {
  return {
    key: `local:${r.id}`, localId: r.id, source: r.source, externalId: r.external_id, title: r.title,
    image: r.image_url, imagePath: r.image_path, servings: r.servings, readyMinutes: r.ready_minutes,
    ingredients: r.ingredients, sourceUrl: r.source_url, attribution: r.attribution,
    // Ältere Favoriten wurden noch mit Fahrenheit gespeichert
    steps: r.source === 'spoonacular' ? r.steps.map(fahrenheitToCelsius) : r.steps,
    favorite: r.favorite,
  }
}

const nowIso = () => new Date().toISOString()

/** Favorit umschalten. API-Rezepte werden beim Merken als deutsche Kopie gespeichert. */
export async function toggleFavorite(ctx: Ctx, view: RecipeView): Promise<boolean> {
  let row: Recipe | undefined
  if (view.localId) row = await db.recipes.get(view.localId)
  else if (view.externalId) {
    row = (await db.recipes.where('external_id').equals(view.externalId).toArray()).find((r) => r.household_id === ctx.householdId)
  }
  if (row) {
    const fav = row.deleted ? true : !row.favorite
    // API-Rezept ohne Favorit braucht keine Kopie mehr → Grabstein
    const deleted = row.source === 'spoonacular' && !fav
    await engine.write('recipes', [{ ...row, favorite: fav, deleted }])
    return fav
  }
  const fresh: Recipe = {
    id: crypto.randomUUID(), household_id: ctx.householdId, source: 'spoonacular', external_id: view.externalId,
    title: view.title, image_path: null, image_url: view.image, servings: view.servings, ready_minutes: view.readyMinutes,
    ingredients: view.ingredients, steps: view.steps, source_url: view.sourceUrl, attribution: view.attribution,
    favorite: true, created_by: ctx.userId, client_ts: 0, srv: 0, deleted: false, created_at: nowIso(),
  }
  await engine.write('recipes', [fresh])
  return true
}

export interface OwnRecipeInput {
  title: string; servings: number; readyMinutes: number | null; ingredients: Ingredient[]; steps: string[]
  imagePath: string | null; sourceUrl: string | null
}

export async function saveOwnRecipe(ctx: Ctx, input: OwnRecipeInput, existing?: Recipe, newId?: string): Promise<Recipe> {
  const row: Recipe = {
    ...(existing ?? {
      id: newId ?? crypto.randomUUID(), household_id: ctx.householdId, source: 'eigen' as const, external_id: null,
      image_url: null, attribution: null, favorite: false, created_by: ctx.userId, client_ts: 0, srv: 0,
      deleted: false, created_at: nowIso(),
    }),
    title: input.title.trim(), servings: input.servings, ready_minutes: input.readyMinutes,
    ingredients: input.ingredients, steps: input.steps, image_path: input.imagePath, source_url: input.sourceUrl,
  }
  await engine.write('recipes', [row])
  return row
}

export async function deleteRecipe(r: Recipe) {
  await engine.write('recipes', [{ ...r, deleted: true }])
}

// ------------------------------------------------------------------ Fotos
/** Verkleinert auf max. 1280 px, JPEG ~80 %. */
export async function compressImage(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Bild konnte nicht verarbeitet werden'))), 'image/jpeg', 0.8))
}

export async function uploadRecipePhoto(ctx: Ctx, recipeId: string, file: File): Promise<string> {
  if (!navigator.onLine) throw new Error('Zum Hochladen des Fotos brauchst du Internet.')
  const blob = await compressImage(file)
  const path = `${ctx.householdId}/${recipeId}-${Date.now()}.jpg`
  const { error } = await sb().storage.from('einkauf-bilder').upload(path, blob, { contentType: 'image/jpeg', upsert: true })
  if (error) throw new Error(`Foto-Upload fehlgeschlagen: ${error.message}`)
  return path
}

const signed = new Map<string, string>()
export async function photoUrl(path: string): Promise<string | null> {
  if (signed.has(path)) return signed.get(path)!
  const { data } = await sb().storage.from('einkauf-bilder').createSignedUrl(path, 60 * 60 * 24 * 7)
  if (data?.signedUrl) signed.set(path, data.signedUrl)
  return data?.signedUrl ?? null
}
