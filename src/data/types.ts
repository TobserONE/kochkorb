// Zeilen wie in Supabase (Schema "einkauf"). Lokal in Dexie identisch gespeichert.

export interface SyncCols {
  household_id: string
  client_ts: number
  srv: number
  deleted: boolean
  created_at: string
  updated_at?: string
}

export interface ListEntry extends SyncCols {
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
  checked_by: string | null
  created_by: string | null
}

export interface Category extends SyncCols {
  id: string
  name: string
  sort_order: number
}

export interface CategoryMemory extends SyncCols {
  id?: string
  name_key: string
  category_id: string
}

export interface Basic extends SyncCols {
  id: string
  name: string
  synonyms: string[]
}

export interface RecipeIngredient {
  amount: number | null
  unit: string | null
  name: string
  note: string | null
}

export interface Recipe extends SyncCols {
  id: string
  source: 'eigen' | 'spoonacular'
  external_id: string | null
  title: string
  image_path: string | null
  image_url: string | null
  servings: number
  ready_minutes: number | null
  ingredients: RecipeIngredient[]
  steps: string[]
  source_url: string | null
  attribution: string | null
  favorite: boolean
  created_by: string | null
}

export type SyncTable = 'list_entries' | 'categories' | 'category_memory' | 'basics' | 'recipes'
export const SYNC_TABLES: SyncTable[] = ['categories', 'category_memory', 'basics', 'recipes', 'list_entries']

export interface Household {
  id: string
  name: string
  invite_code: string
}

export interface Member {
  household_id: string
  user_id: string
  display_name: string
}
