import { useEffect, useState } from 'react'
import { configured } from './data/supabase'
import { getMeta } from './data/db'
import { hasPendingRecipe, onRecipeLink } from './data/draft'
import { loadHouseholds, pendingInvite, startHousehold, useSession } from './data/session'
import { HouseholdScreen, LoginScreen } from './screens/Auth'
import { ListScreen } from './screens/ListScreen'
import { MoreScreen } from './screens/MoreScreen'
import { PantryScreen } from './screens/PantryScreen'
import { RecipesScreen } from './screens/RecipesScreen'
import { TabBar, ToastProvider, type TabId } from './ui/ui'

export default function App() {
  if (!configured) return <SetupMissing />
  return (
    <ToastProvider>
      <Shell />
    </ToastProvider>
  )
}

function Shell() {
  const session = useSession()
  const [householdId, setHouseholdId] = useState<string | null | undefined>(undefined)
  const [tab, setTab] = useState<TabId>(() => (hasPendingRecipe() ? 'rezepte' : 'liste'))
  const userId = session?.user.id

  // Rezept-Link angetippt, während die App schon offen ist
  useEffect(() => onRecipeLink(() => setTab('rezepte')), [])

  useEffect(() => {
    if (!userId) { setHouseholdId(undefined); return }
    let alive = true
    ;(async () => {
      // Offline-Start: zuletzt genutzten Haushalt sofort zeigen
      const last = await getMeta<string>('household')
      if (last && alive && !pendingInvite()) {
        setHouseholdId(last)
        void startHousehold(last)
      }
      const hs = await loadHouseholds(userId)
      if (!alive) return
      if (pendingInvite()) { setHouseholdId(null); return }
      const pick = hs.find((h) => h.id === last)?.id ?? hs[0]?.id ?? null
      setHouseholdId(pick)
      if (pick && pick !== last) void startHousehold(pick)
    })()
    return () => { alive = false }
  }, [userId])

  if (session === undefined) return <Loading />
  if (!session) return <LoginScreen />
  if (householdId === undefined) return <Loading />
  if (householdId === null) {
    return (
      <HouseholdScreen onDone={async (id) => {
        await loadHouseholds(session.user.id)
        await startHousehold(id)
        setHouseholdId(id)
      }} />
    )
  }

  const ctx = { householdId, userId: session.user.id }
  return (
    <div className="app">
      {tab === 'liste' && <ListScreen ctx={ctx} />}
      {tab === 'rezepte' && <RecipesScreen ctx={ctx} />}
      {tab === 'vorrat' && <PantryScreen ctx={ctx} />}
      {tab === 'mehr' && <MoreScreen ctx={ctx} email={session.user.email ?? ''} />}
      <TabBar current={tab} onChange={setTab} />
    </div>
  )
}

function Loading() {
  return <div className="empty" aria-busy="true"><span className="spinner" aria-label="Lädt" /></div>
}

function SetupMissing() {
  return (
    <main className="center-page">
      <h1>Fast fertig</h1>
      <p>Die Verbindung zu Supabase fehlt. Lege eine Datei <code>.env.local</code> an (Vorlage: <code>.env.example</code>) mit <code>VITE_SUPABASE_URL</code> und <code>VITE_SUPABASE_ANON_KEY</code> und starte neu.</p>
    </main>
  )
}
