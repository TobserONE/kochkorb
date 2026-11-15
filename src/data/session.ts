// Anmeldung, Haushalt, Sync-Start. Bewusst ohne Zustandsbibliothek.
import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { db, getMeta, setMeta, wipeLocal } from './db'
import { supabaseRemote } from './remote'
import { sb, supabase } from './supabase'
import { SyncEngine, type SyncStatus } from './sync'
import type { Household, Member } from './types'

export const engine = new SyncEngine(supabaseRemote)

const PENDING_INVITE = 'kochkorb-einladung'

/** Einladungscode aus "#/einladung/ABCD1234" merken (überlebt den Login). */
export function captureInviteFromUrl() {
  const m = location.hash.match(/#\/einladung\/([A-Za-z0-9]{6,12})/)
  if (m) {
    try { localStorage.setItem(PENDING_INVITE, m[1].toUpperCase()) } catch { /* privat */ }
    history.replaceState(null, '', location.pathname + location.search)
  }
}
export function pendingInvite(): string | null {
  try { return localStorage.getItem(PENDING_INVITE) } catch { return null }
}
export function clearInvite() {
  try { localStorage.removeItem(PENDING_INVITE) } catch { /* egal */ }
}

export function inviteLink(code: string) {
  return `${location.origin}${import.meta.env.BASE_URL}#/einladung/${code}`
}

export function useSession() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  useEffect(() => {
    if (!supabase) { setSession(null); return }
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  return session
}

export async function signIn(email: string, password: string) {
  const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password })
  if (error) throw new Error(authMessage(error.message))
}

export async function signUp(email: string, password: string) {
  // Neue Konten nur mit gültiger Einladung (die echte Sperre sitzt in create_household/join_household)
  const code = pendingInvite()
  if (!code || (await checkInvite(code)) === 'ungueltig') {
    throw new Error('Neue Konten gibt es nur über einen gültigen Einladungslink.')
  }
  const { data, error } = await sb().auth.signUp({ email: email.trim(), password })
  if (error) throw new Error(authMessage(error.message))
  // Bei aktivierter Auto-Bestätigung gibt es sofort eine Sitzung
  if (!data.session) throw new Error('Konto angelegt, aber noch nicht bestätigt. Bitte melde dich beim Admin.')
}

function authMessage(m: string) {
  if (/invalid login credentials/i.test(m)) return 'E-Mail oder Passwort stimmt nicht.'
  if (/already registered|already exists/i.test(m)) return 'Für diese E-Mail gibt es schon ein Konto. Bitte anmelden.'
  if (/password should be at least|weak password/i.test(m)) return 'Das Passwort ist zu kurz (mindestens 8 Zeichen).'
  if (/rate limit|too many/i.test(m)) return 'Zu viele Versuche. Bitte kurz warten.'
  if (/fetch|network/i.test(m)) return 'Keine Verbindung. Bist du online?'
  return m
}

export async function signOut() {
  engine.stop()
  await sb().auth.signOut()
  await wipeLocal()
}

export interface DeleteResult { loginDeleted: boolean; households: { deleted: number; left: number } }

/** Konto löschen (Edge Function "account"), danach alles Lokale entfernen. */
export async function deleteAccount(): Promise<DeleteResult> {
  if (!navigator.onLine) throw new Error('Zum Löschen brauchst du Internet.')
  // Abgleich anhalten, damit nach dem Löschen nichts mehr hochgeladen wird
  engine.stop()
  const { data, error } = await sb().functions.invoke('account', { body: { action: 'delete' } })
  if (error) {
    let msg = error.message
    try { msg = (await (error as { context: Response }).context.json()).error ?? msg } catch { /* egal */ }
    throw new Error(`Löschen hat nicht geklappt (${msg}). Bitte später noch mal versuchen.`)
  }
  await sb().auth.signOut({ scope: 'local' }).catch(() => {})
  await wipeLocal()
  for (const k of ['kochkorb-email', 'kochkorb-name', PENDING_INVITE]) { try { localStorage.removeItem(k) } catch { /* egal */ } }
  return data as DeleteResult
}

/** Haushalte des Nutzers vom Server holen und lokal ablegen (für Offline-Start). */
export async function loadHouseholds(userId: string): Promise<Household[]> {
  try {
    const { data: mem, error } = await sb().from('members').select('household_id, user_id, display_name').eq('user_id', userId)
    if (error) throw error
    const ids = (mem ?? []).map((m) => m.household_id)
    if (!ids.length) {
      await db.households.clear()
      return []
    }
    const { data: hs, error: e2 } = await sb().from('households').select('id, name, invite_code').in('id', ids)
    if (e2) throw e2
    const { data: all } = await sb().from('members').select('household_id, user_id, display_name').in('household_id', ids)
    await db.transaction('rw', db.households, db.members, async () => {
      await db.households.clear()
      await db.households.bulkPut(hs ?? [])
      await db.members.clear()
      await db.members.bulkPut((all ?? []) as Member[])
    })
    return hs ?? []
  } catch {
    // offline: was zuletzt bekannt war
    return db.households.toArray()
  }
}

export async function createHousehold(name: string, displayName: string, code?: string) {
  const { data, error } = await sb().rpc('create_household', { p_name: name, p_display_name: displayName, p_code: code ?? null })
  if (error) throw new Error(/Einladung/.test(error.message) ? 'Diese Einladung ist ungültig, schon benutzt oder abgelaufen.' : error.message)
  clearInvite()
  return data as string
}

export type InviteKind = 'haushalt' | 'gruendung' | 'ungueltig'

/** Was für ein Code ist das? Haushalt beitreten, eigenen Haushalt gründen – oder ungültig. Geht auch ohne Login. */
export async function checkInvite(code: string): Promise<InviteKind> {
  const { data, error } = await sb().rpc('check_invite', { p_code: code })
  if (error) throw new Error('Einladung konnte nicht geprüft werden. Bist du online?')
  return data as InviteKind
}

/** Einladung für jemanden, der einen eigenen Haushalt gründen soll (einmal gültig, 14 Tage). */
export async function newSignupInvite(): Promise<string> {
  const { data, error } = await sb().rpc('new_signup_invite')
  if (error) throw new Error(error.message)
  return data as string
}

export async function joinHousehold(code: string, displayName: string) {
  const { data, error } = await sb().rpc('join_household', { p_code: code, p_display_name: displayName })
  if (error) throw new Error(/ungültig/.test(error.message) ? 'Dieser Einladungscode ist ungültig.' : error.message)
  clearInvite()
  return data as string
}

export async function newInviteCode(householdId: string) {
  const { data, error } = await sb().rpc('new_invite_code', { p_household: householdId })
  if (error) throw new Error(error.message)
  await db.households.update(householdId, { invite_code: data as string })
  return data as string
}

export async function startHousehold(householdId: string) {
  const prev = await getMeta<string>('household')
  if (prev && prev !== householdId) await engine.resetCursors()
  await setMeta('household', householdId)
  await engine.start(householdId)
}

export function useSyncStatus() {
  const [s, setS] = useState<SyncStatus>(engine.status)
  useEffect(() => {
    const off = engine.onStatus(setS)
    return () => { off() }
  }, [])
  return s
}

/** Beim Zurückkehren in die App / wieder online: abgleichen. */
export function installSyncTriggers() {
  const go = () => void engine.sync()
  window.addEventListener('online', go)
  window.addEventListener('offline', go)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') go()
  })
  setInterval(go, 60_000) // Sicherheitsnetz, falls Realtime still ausfällt
}
