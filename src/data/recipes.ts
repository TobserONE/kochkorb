// Eigene Rezepte und Favoriten: lokal gespeichert + Sync.
import type { Ingredient } from '../lib/recipe'
import type { Ctx } from './actions'
import { engine } from './session'
import { sb } from './supabase'
import type { Recipe } from './types'

const nowIso = () => new Date().toISOString()

/** Favorit umschalten, liefert den neuen Zustand. */
export async function toggleFavorite(r: Recipe): Promise<boolean> {
  await engine.write('recipes', [{ ...r, favorite: !r.favorite }])
  return !r.favorite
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
