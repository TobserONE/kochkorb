import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowDown, ArrowUp, Copy, LogOut, Plus, RefreshCw, Share2 } from 'lucide-react'
import { addCategory, moveCategory, renameCategory, type Ctx } from '../data/actions'
import { db } from '../data/db'
import { engine, inviteLink, newInviteCode, signOut } from '../data/session'
import { useToast } from '../ui/ui'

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

  const share = async () => {
    if (!household) return
    const link = inviteLink(household.invite_code)
    const text = `Komm in unseren Haushalt „${household.name}“ bei Kochkorb: ${link} (Code: ${household.invite_code})`
    try {
      if (navigator.share) await navigator.share({ title: 'Kochkorb-Einladung', text, url: link })
      else { await navigator.clipboard.writeText(text); toast('Einladung kopiert') }
    } catch { /* abgebrochen */ }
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

      <h2 className="section-title">Jemanden einladen</h2>
      <div className="card">
        <p className="small" style={{ marginTop: 0 }}>Schick den Link per WhatsApp &amp; Co. Wer ihn öffnet, meldet sich an und ist direkt im Haushalt.</p>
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

      <h2 className="section-title">Kategorien (Reihenfolge wie euer Laufweg im Laden)</h2>
      <ul className="settings-list">
        {categories.map((c, i) => (
          <li key={c.id}>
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
            <button className="icon-btn" aria-label={`${c.name} nach oben`} disabled={i === 0} onClick={() => void moveCategory(categories, c.id, -1)}><ArrowUp size={20} aria-hidden /></button>
            <button className="icon-btn" aria-label={`${c.name} nach unten`} disabled={i === categories.length - 1} onClick={() => void moveCategory(categories, c.id, 1)}><ArrowDown size={20} aria-hidden /></button>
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
      <p className="xs muted">Kochkorb {__APP_VERSION__}</p>
    </div>
  )
}
