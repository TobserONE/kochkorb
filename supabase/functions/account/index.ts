// Edge Function "account": Konto löschen (DSGVO Art. 17).
// Aufruf nur mit gültigem Login (JWT-Prüfung beim Deploy aktiv).
//
// POST { action: "delete" } → { ok: true, loginDeleted: boolean, households: { deleted, left } }
//
// Ablauf:
//  1. Haushalte, in denen man allein ist → komplett löschen (Listen, Rezepte, Vorrat, Fotos).
//  2. Gemeinsame Haushalte → nur austreten; die Daten gehören dem Haushalt und bleiben für die anderen.
//  3. Login löschen – AUSSER es wird noch von einer anderen App in diesem Supabase-Projekt genutzt
//     (Nihon-App: public.items hängt mit ON DELETE CASCADE am Login). Dann bleibt das Login bestehen.

import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const url = Deno.env.get('SUPABASE_URL')!
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const einkauf = createClient(url, key, { db: { schema: 'einkauf' }, auth: { persistSession: false } })
const pub = createClient(url, key, { auth: { persistSession: false } })

/** Alle Fotos eines Haushalts aus dem Storage entfernen. */
async function deletePhotos(householdId: string) {
  const bucket = pub.storage.from('einkauf-bilder')
  for (;;) {
    const { data, error } = await bucket.list(householdId, { limit: 100 })
    if (error) throw error
    if (!data?.length) return
    const { error: e2 } = await bucket.remove(data.map((f) => `${householdId}/${f.name}`))
    if (e2) throw e2
    if (data.length < 100) return
  }
}

/** Wird das Login noch von einer anderen App genutzt? Im Zweifel: ja (Login nicht löschen). */
async function usedElsewhere(userId: string): Promise<boolean> {
  const { count, error } = await pub.from('items').select('user_id', { count: 'exact', head: true }).eq('user_id', userId)
  if (error) {
    // Tabelle fehlt (z. B. eigenes Projekt ohne Nihon-App) → keine andere App
    if (error.code === '42P01' || error.code === 'PGRST205') return false
    console.error('items check', error)
    return true
  }
  return (count ?? 0) > 0
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  try {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: auth } = await pub.auth.getUser(token)
    const user = auth?.user
    if (!user) return json({ error: 'auth' }, 401)

    const body = await req.json().catch(() => ({}))
    if (body.action !== 'delete') return json({ error: 'action' }, 400)

    const { data: mine, error: e1 } = await einkauf.from('members').select('household_id').eq('user_id', user.id)
    if (e1) throw e1
    let deleted = 0
    let left = 0
    for (const { household_id } of mine ?? []) {
      const { data: all, error: e2 } = await einkauf.from('members').select('user_id').eq('household_id', household_id)
      if (e2) throw e2
      const others = (all ?? []).filter((m) => m.user_id !== user.id)
      if (!others.length) {
        await deletePhotos(household_id)
        const { error } = await einkauf.from('households').delete().eq('id', household_id)
        if (error) throw error
        deleted++
      } else {
        // Haushalt bleibt: Gründer-Rolle an ein anderes Mitglied übergeben, dann austreten
        await einkauf.from('households').update({ created_by: others[0].user_id }).eq('id', household_id).eq('created_by', user.id)
        const { error } = await einkauf.from('members').delete().eq('household_id', household_id).eq('user_id', user.id)
        if (error) throw error
        left++
      }
    }

    let loginDeleted = false
    if (!(await usedElsewhere(user.id))) {
      const { error } = await pub.auth.admin.deleteUser(user.id)
      if (error) throw error
      loginDeleted = true
    }
    return json({ ok: true, loginDeleted, households: { deleted, left } })
  } catch (e) {
    console.error(e)
    return json({ error: e instanceof Error ? e.message : 'unbekannt' }, 500)
  }
})
