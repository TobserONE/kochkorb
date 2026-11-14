// Supabase als Gegenstelle für die SyncEngine.
import { sb } from './supabase'
import type { Remote } from './sync'
import { SYNC_TABLES, type SyncTable } from './types'

const CONFLICT: Record<SyncTable, string> = {
  list_entries: 'id',
  categories: 'id',
  category_memory: 'household_id,name_key',
  basics: 'id',
  recipes: 'id',
}

export const supabaseRemote: Remote = {
  async upsert(table, rows) {
    // in Häppchen, damit einzelne Anfragen klein bleiben
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await sb().from(table).upsert(rows.slice(i, i + 200), { onConflict: CONFLICT[table] })
      if (error) throw new Error(`${table}: ${error.message}`)
    }
  },

  async pull(table, householdId, afterSrv) {
    const { data, error } = await sb()
      .from(table)
      .select('*')
      .eq('household_id', householdId)
      .gt('srv', afterSrv)
      .order('srv', { ascending: true })
      .limit(1000)
    if (error) throw new Error(`${table}: ${error.message}`)
    return data ?? []
  },

  subscribe(householdId, onChange) {
    const ch = sb().channel(`einkauf:${householdId}`)
    for (const t of SYNC_TABLES) {
      ch.on('postgres_changes', { event: '*', schema: 'einkauf', table: t, filter: `household_id=eq.${householdId}` }, () => onChange())
    }
    ch.subscribe((status) => {
      // Nach (Wieder-)Verbindung verpasste Änderungen holen
      if (status === 'SUBSCRIBED') onChange()
    })
    return () => {
      void sb().removeChannel(ch)
    }
  },
}
