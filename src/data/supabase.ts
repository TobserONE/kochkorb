import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const configured = Boolean(url && key && !url.includes('<'))

// Eigenes Schema "einkauf"; eigener Speicher-Schlüssel, damit sich die Sitzung
// nicht mit anderen Apps auf derselben Domain (github.io) vermischt.
export const supabase: SupabaseClient<any, 'einkauf'> | null = configured
  ? createClient<any, 'einkauf'>(url!, key!, {
      db: { schema: 'einkauf' },
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'kochkorb-auth', detectSessionInUrl: false },
    })
  : null

export function sb() {
  if (!supabase) throw new Error('Supabase ist nicht konfiguriert')
  return supabase
}
