import { useEffect, useState } from 'react'
import { Archive, ChefHat } from 'lucide-react'
import { configured } from './data/supabase'
import { getMeta } from './data/db'
import { loadHouseholds, pendingInvite, startHousehold, useSession } from './data/session'
import { HouseholdScreen, LoginScreen } from './screens/Auth'
import { ListScreen } from './screens/ListScreen'
import { MoreScreen } from './screens/MoreScreen'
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
  const [tab, setTab] = useState<TabId>('liste')
  const userId = session?.user.id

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
      {tab === 'rezepte' && <Soon icon={<ChefHat size={36} aria-hidden />} title="Rezepte" text="Kommt in Schritt 2: suchen, Favoriten, eigene Rezepte und Text-Import." />}
      {tab === 'vorrat' && <Soon icon={<Archive size={36} aria-hidden />} title="Vorrat" text="Kommt in Schritt 4: eure Basics wie Salz und Öl." />}
      {tab === 'mehr' && <MoreScreen ctx={ctx} email={session.user.email ?? ''} />}
      <TabBar current={tab} onChange={setTab} />
    </div>
  )
}

function Soon({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="page">
      <header className="topbar"><h1>{title}</h1></header>
      <div className="empty"><div className="icon-circle">{icon}</div><p>{text}</p></div>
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
