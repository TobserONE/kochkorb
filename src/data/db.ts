import Dexie, { type Table } from 'dexie'
import type { Basic, Category, CategoryMemory, Household, ListEntry, Member, Recipe, SyncTable } from './types'

export interface OutboxItem {
  seq?: number
  table: SyncTable
  key: string // id bzw. name_key bei category_memory
}

export interface MetaItem {
  key: string
  value: unknown
}

export class KochkorbDB extends Dexie {
  list_entries!: Table<ListEntry, string>
  categories!: Table<Category, string>
  category_memory!: Table<CategoryMemory, string>
  basics!: Table<Basic, string>
  recipes!: Table<Recipe, string>
  households!: Table<Household, string>
  members!: Table<Member, [string, string]>
  outbox!: Table<OutboxItem, number>
  meta!: Table<MetaItem, string>

  constructor(name = 'kochkorb') {
    super(name)
    this.version(1).stores({
      list_entries: 'id, household_id, name_key, srv',
      categories: 'id, household_id, srv',
      category_memory: 'name_key, household_id, srv',
      basics: 'id, household_id, srv',
      recipes: 'id, household_id, srv, external_id',
      households: 'id',
      members: '[household_id+user_id], household_id',
      outbox: '++seq, [table+key]',
      meta: 'key',
    })
  }
}

export const db = new KochkorbDB()

/** Primärschlüssel einer Sync-Zeile in Dexie. */
export function localKey(table: SyncTable, row: { id?: string; name_key?: string }): string {
  return table === 'category_memory' ? row.name_key! : row.id!
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined
}

export async function setMeta(key: string, value: unknown) {
  await db.meta.put({ key, value })
}

/** Alles Lokale löschen (Abmelden). */
export async function wipeLocal() {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear()
  })
}
