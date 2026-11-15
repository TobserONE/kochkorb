import { useState } from 'react'
import { ShoppingBasket } from 'lucide-react'
import { createHousehold, joinHousehold, pendingInvite, signIn, signUp } from '../data/session'
import { PrivacyPage } from './Privacy'

function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark"><ShoppingBasket size={28} aria-hidden /></div>
      <div>
        <h1>Kochkorb</h1>
        <div className="muted small">Einkaufen &amp; Kochen zu zweit</div>
      </div>
    </div>
  )
}

/** S01 Anmelden / Konto erstellen (+ Hinweis bei Einladung, S16) */
export function LoginScreen() {
  const invite = pendingInvite()
  const [mode, setMode] = useState<'login' | 'signup'>(invite ? 'signup' : 'login')
  const [email, setEmail] = useState(() => { try { return localStorage.getItem('kochkorb-email') ?? '' } catch { return '' } })
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [privacy, setPrivacy] = useState(false)

  if (privacy) return <PrivacyPage onClose={() => setPrivacy(false)} />

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError('Bitte eine gültige E-Mail-Adresse eingeben.'); return }
    if (mode === 'signup' && password.length < 8) { setError('Das Passwort braucht mindestens 8 Zeichen.'); return }
    if (!password) { setError('Bitte das Passwort eingeben.'); return }
    setBusy(true); setError(null)
    try {
      if (mode === 'login') await signIn(email, password)
      else await signUp(email, password)
      try { localStorage.setItem('kochkorb-email', email.trim()) } catch { /* egal */ }
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  return (
    <main className="center-page">
      <Brand />
      {invite && <div className="notice">Du wurdest in einen Haushalt eingeladen. Leg dir ein Konto an (oder melde dich an), dann geht’s direkt los.</div>}
      <form onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="email">E-Mail-Adresse</label>
          <input id="email" className="input" type="email" inputMode="email" autoComplete="username"
            value={email} onChange={(e) => setEmail(e.target.value)} placeholder="du@beispiel.de" />
        </div>
        <div className="field">
          <label htmlFor="pw">Passwort</label>
          <input id="pw" className="input" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!error} />
          {mode === 'signup' && <span className="xs muted">Mindestens 8 Zeichen. Dein Handy kann es sich merken – du bleibst ohnehin angemeldet.</span>}
        </div>
        {error && <p className="error-text" role="alert">{error}</p>}
        <button className="btn btn-primary btn-lg" disabled={busy}>
          {busy ? <span className="spinner" aria-hidden /> : null} {mode === 'login' ? 'Anmelden' : 'Konto erstellen'}
        </button>
      </form>
      <p className="small" style={{ textAlign: 'center' }}>
        {mode === 'login' ? 'Noch kein Konto?' : 'Schon ein Konto?'}{' '}
        <button className="btn btn-ghost" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(null) }}>
          {mode === 'login' ? 'Konto erstellen' : 'Anmelden'}
        </button>
      </p>
      <p className="xs muted" style={{ textAlign: 'center' }}>
        {mode === 'signup' && 'Mit dem Konto gelten unsere '}
        <button className="btn btn-ghost link-btn" onClick={() => setPrivacy(true)}>{mode === 'signup' ? 'Datenschutzhinweise' : 'Datenschutz'}</button>
        {mode === 'signup' && '.'}
      </p>
    </main>
  )
}

/** S03: Haushalt anlegen oder beitreten */
export function HouseholdScreen({ onDone }: { onDone: (id: string) => Promise<void> | void }) {
  const invite = pendingInvite()
  const [name, setName] = useState(() => localStorage.getItem('kochkorb-name') ?? '')
  const [household, setHousehold] = useState('Unser Haushalt')
  const [code, setCode] = useState(invite ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (fn: () => Promise<string>) => {
    if (!name.trim()) { setError('Wie heißt du? Das sehen die anderen im Haushalt.'); return }
    if (busy) return
    setBusy(true); setError(null)
    try {
      try { localStorage.setItem('kochkorb-name', name.trim()) } catch { /* egal */ }
      // Button bleibt gesperrt, bis die App umgeschaltet hat – sonst entsteht beim zweiten Tippen ein zweiter Haushalt.
      await onDone(await fn())
    } catch (e) { setError((e as Error).message); setBusy(false) }
  }

  return (
    <main className="center-page">
      <Brand />
      <div className="field">
        <label htmlFor="dn">Dein Name</label>
        <input id="dn" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" />
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}

      <section className="card">
        <h2>{invite ? 'Einladung annehmen' : 'Einem Haushalt beitreten'}</h2>
        <div className="field">
          <label htmlFor="code">Einladungscode</label>
          <input id="code" className="input code-box" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={12} autoCapitalize="characters" />
        </div>
        <button className="btn btn-primary btn-lg" disabled={busy || code.trim().length < 6}
          onClick={() => run(() => joinHousehold(code, name.trim()))}>Beitreten</button>
      </section>

      {!invite && (
        <section className="card">
          <h2>Neuen Haushalt anlegen</h2>
          <div className="field">
            <label htmlFor="hh">Name des Haushalts</label>
            <input id="hh" className="input" value={household} onChange={(e) => setHousehold(e.target.value)} maxLength={60} />
          </div>
          <button className="btn btn-secondary btn-lg" disabled={busy || !household.trim()}
            onClick={() => run(() => createHousehold(household.trim(), name.trim()))}>Anlegen</button>
          <p className="muted small">Danach kannst du andere per Link dazuholen.</p>
        </section>
      )}
    </main>
  )
}
