import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Copy, GripVertical, LogOut, Plus, RefreshCw, Share2, ShieldCheck, Trash2, UserPlus } from 'lucide-react'
import { addCategory, moveCategory, renameCategory, reorderCategories, type Ctx } from '../data/actions'
import { dragTarget } from '../lib/reorder'
import { db } from '../data/db'
import { deleteAccount, engine, inviteLink, newInviteCode, newSignupInvite, signOut } from '../data/session'
import { BottomSheet, useToast } from '../ui/ui'
import { PrivacyPage } from './Privacy'

/** S13 Mehr · S14 Kategorien · S15 Haushalt & Einladen */
export function MoreScreen({ ctx, email }: { ctx: Ctx; email: string }) {
  const toast = useToast()
  const household = useLiveQuery(() => db.households.get(ctx.householdId), [ctx.householdId])
  const members = useLiveQuery(() => db.members.where('household_id').equals(ctx.householdId).toArray(), [ctx.householdId]) ?? []
  const categories = (useLiveQuery(() => db.categories.where('household_id').equals(ctx.householdId).toArray(), [ctx.householdId]) ?? [])
    .filter((c) => !c.deleted).sort((a, b) => a.sort_order - b.sort_order)
  const [newCat, setNewCat] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameText, setRenameText] = useState('')
  // Ziehen am Griff: Zeile folgt dem Finger, die anderen rücken nach
  const [drag, setDrag] = useState<{ from: number; dy: number; h: number } | null>(null)
  const startY = useRef(0)
  const target = drag ? dragTarget(drag.from, drag.dy, drag.h, categories.length) : -1
  const shift = (i: number) => {
    if (!drag || i === drag.from) return drag && i === drag.from ? drag.dy : 0
    if (drag.from < target && i > drag.from && i <= target) return -drag.h
    if (drag.from > target && i < drag.from && i >= target) return drag.h
    return 0
  }
  const [privacy, setPrivacy] = useState(false)
  const [deleting, setDeleting] = useState(false)

  if (privacy) return <PrivacyPage onClose={() => setPrivacy(false)} />

  const share = async () => {
    if (!household) return
    const link = inviteLink(household.invite_code)
    const text = `Komm in unseren Haushalt „${household.name}“ bei Kochkorb: ${link} (Code: ${household.invite_code})`
    try {
      if (navigator.share) await navigator.share({ title: 'Kochkorb-Einladung', text, url: link })
      else { await navigator.clipboard.writeText(text); toast('Einladung kopiert') }
    } catch { /* abgebrochen */ }
  }

  const shareSignup = async () => {
    let code: string
    try { code = await newSignupInvite() } catch (e) { toast((e as Error).message); return }
    const link = inviteLink(code)
    const text = `Probier Kochkorb aus – unsere Einkaufsliste mit Rezepten. Mit diesem Link legst du dir einen eigenen Haushalt an (gilt einmal, 14 Tage): ${link}`
    try {
      if (navigator.share) await navigator.share({ title: 'Kochkorb-Einladung', text, url: link })
      else { await navigator.clipboard.writeText(text); toast('Einladung kopiert') }
    } catch {
      // Teilen abgebrochen: Link trotzdem in die Zwischenablage, damit die Einladung nicht verloren ist
      try { await navigator.clipboard.writeText(text); toast('Einladung kopiert') } catch { /* egal */ }
    }
  }

  return (
    <div className="page">
      <header className="topbar"><h1>Mehr</h1></header>

      <h2 className="section-title">Haushalt</h2>
      <ul className="settings-list">
        <li><span><strong>{household?.name ?? '…'}</strong></span></li>
        {members.map((m) => (
          <li key={m.user_id}><span>{m.display_name}{m.user_id === ctx.userId ? ' (du)' : ''}</span></li>
        ))}
      </ul>

      <h2 className="section-title">In euren Haushalt einladen</h2>
      <div className="card">
        <p className="small" style={{ marginTop: 0 }}>Schick den Link per WhatsApp &amp; Co. Wer ihn öffnet, meldet sich an und ist direkt in eurem Haushalt.</p>
        <p className="code-box">{household?.invite_code}</p>
        <div className="row">
          <button className="btn btn-primary" onClick={() => void share()}><Share2 size={18} aria-hidden /> Einladung teilen</button>
          <button className="icon-btn" aria-label="Link kopieren" onClick={() => household && navigator.clipboard.writeText(inviteLink(household.invite_code)).then(() => toast('Link kopiert'))}>
            <Copy size={20} aria-hidden />
          </button>
          <button className="icon-btn" aria-label="Neuen Code erzeugen (alter wird ungültig)"
            onClick={() => newInviteCode(ctx.householdId).then(() => toast('Neuer Code – der alte gilt nicht mehr'), (e) => toast(e.message))}>
            <RefreshCw size={20} aria-hidden />
          </button>
        </div>
      </div>

      <h2 className="section-title">Freunde mit eigenem Haushalt einladen</h2>
      <div className="card">
        <p className="small" style={{ marginTop: 0 }}>Für jemanden, der Kochkorb für sich selbst nutzen will. Der Link gilt einmal und 14 Tage lang. Neue Konten gibt es nur über solche Einladungen.</p>
        <button className="btn btn-secondary" onClick={() => void shareSignup()}><UserPlus size={18} aria-hidden /> Einladung erstellen &amp; teilen</button>
      </div>

      <h2 className="section-title">Kategorien – am Griff ziehen, wie euer Weg durch den Laden</h2>
      <ul className="settings-list">
        {categories.map((c, i) => (
          <li key={c.id} className={drag?.from === i ? 'dragging' : undefined}
            style={drag ? { transform: `translateY(${shift(i)}px)`, transition: drag.from === i ? 'none' : 'transform 150ms var(--ease)' } : undefined}>
            {renaming === c.id ? (
              <form style={{ flex: 1, display: 'flex', gap: 8 }} onSubmit={(e) => { e.preventDefault(); void renameCategory(c, renameText); setRenaming(null) }}>
                <input className="input" value={renameText} onChange={(e) => setRenameText(e.target.value)} autoFocus aria-label="Neuer Name" />
                <button className="btn btn-primary">OK</button>
              </form>
            ) : (
              <span onDoubleClick={() => { setRenaming(c.id); setRenameText(c.name) }}>
                <button className="btn btn-ghost" style={{ padding: 0, color: 'inherit', fontWeight: 400 }} onClick={() => { setRenaming(c.id); setRenameText(c.name) }}>{c.name}</button>
              </span>
            )}
            <button
              className="icon-btn drag-handle" aria-label={`${c.name} verschieben – ziehen oder Pfeiltasten`}
              onPointerDown={(e) => {
                const li = (e.currentTarget as HTMLElement).closest('li')!
                try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* egal */ }
                startY.current = e.clientY
                setDrag({ from: i, dy: 0, h: li.offsetHeight })
              }}
              onPointerMove={(e) => { if (drag) setDrag({ ...drag, dy: e.clientY - startY.current }) }}
              onPointerUp={() => { if (drag) void reorderCategories(categories, drag.from, target); setDrag(null) }}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp' && i > 0) { e.preventDefault(); void moveCategory(categories, c.id, -1) }
                if (e.key === 'ArrowDown' && i < categories.length - 1) { e.preventDefault(); void moveCategory(categories, c.id, 1) }
              }}
            >
              <GripVertical size={22} aria-hidden />
            </button>
          </li>
        ))}
        <li>
          <form style={{ flex: 1, display: 'flex', gap: 8, padding: '8px 0' }} onSubmit={(e) => { e.preventDefault(); void addCategory(ctx, categories, newCat); setNewCat('') }}>
            <input className="input" value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="Neue Kategorie" aria-label="Neue Kategorie" />
            <button className="icon-btn" aria-label="Kategorie hinzufügen" disabled={!newCat.trim()}><Plus size={22} aria-hidden /></button>
          </form>
        </li>
      </ul>

      <h2 className="section-title">Konto</h2>
      <ul className="settings-list">
        <li><span className="small muted">Angemeldet als {email}</span></li>
        <li>
          <span>Jetzt abgleichen</span>
          <button className="icon-btn" aria-label="Jetzt abgleichen" onClick={() => void engine.sync()}><RefreshCw size={20} aria-hidden /></button>
        </li>
        <li>
          <span>Abmelden</span>
          <button className="icon-btn" aria-label="Abmelden" onClick={() => { if (confirm('Abmelden? Nicht abgeglichene Änderungen auf diesem Gerät gehen verloren.')) void signOut() }}>
            <LogOut size={20} aria-hidden />
          </button>
        </li>
      </ul>

      <h2 className="section-title">Datenschutz</h2>
      <ul className="settings-list">
        <li>
          <span>Datenschutzhinweise</span>
          <button className="icon-btn" aria-label="Datenschutzhinweise lesen" onClick={() => setPrivacy(true)}><ShieldCheck size={20} aria-hidden /></button>
        </li>
        <li>
          <span style={{ color: 'var(--color-danger)' }}>Konto löschen</span>
          <button className="icon-btn" aria-label="Konto löschen" onClick={() => setDeleting(true)}><Trash2 size={20} aria-hidden color="var(--color-danger)" /></button>
        </li>
      </ul>
      <p className="xs muted">Kochkorb {__APP_VERSION__}</p>

      {deleting && <DeleteAccountSheet alone={members.length <= 1} householdName={household?.name ?? ''} onClose={() => setDeleting(false)} />}
    </div>
  )
}

function DeleteAccountSheet({ alone, householdName, onClose }: { alone: boolean; householdName: string; onClose: () => void }) {
  const toast = useToast()
  const [confirmText, setConfirmText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ok = confirmText.trim().toUpperCase() === 'LÖSCHEN'

  const run = async () => {
    setBusy(true); setError(null)
    try {
      const r = await deleteAccount()
      toast(r.loginDeleted
        ? 'Dein Konto ist gelöscht.'
        : 'Deine Kochkorb-Daten sind gelöscht. Dein Login bleibt, weil eine andere App ihn noch nutzt.')
    } catch (e) { setError((e as Error).message); setBusy(false) }
  }

  return (
    <BottomSheet title="Konto löschen?" onClose={onClose}>
      {alone ? (
        <p className="small" style={{ marginTop: 0 }}>Du bist allein in „{householdName}“. Der Haushalt wird mit <strong>allen Listen, Rezepten, Fotos und dem Vorrat</strong> gelöscht.</p>
      ) : (
        <p className="small" style={{ marginTop: 0 }}>Du trittst aus „{householdName}“ aus. Die Liste und die Rezepte bleiben für die anderen erhalten, auch was du eingetragen hast.</p>
      )}
      <p className="small">Dein Login wird ebenfalls gelöscht. <strong>Das lässt sich nicht rückgängig machen.</strong></p>
      <div className="field">
        <label htmlFor="del-confirm">Zur Bestätigung LÖSCHEN eintippen</label>
        <input id="del-confirm" className="input" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" autoCapitalize="characters" />
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="sheet-actions">
        <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Abbrechen</button>
        <button className="btn btn-danger-solid" disabled={!ok || busy} onClick={() => void run()}>
          {busy ? <span className="spinner" aria-hidden /> : null} Endgültig löschen
        </button>
      </div>
    </BottomSheet>
  )
}
