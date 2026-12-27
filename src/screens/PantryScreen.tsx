import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Archive, Check, Plus, ShoppingCart, X } from 'lucide-react'
import { deleteBasic, markBasicAvailable, markBasicEmpty, saveBasic, type Ctx } from '../data/actions'
import { db } from '../data/db'
import type { Basic, Category, CategoryMemory } from '../data/types'
import { basicStatus } from '../lib/basics'
import { categoryFor, sectionsByCategory } from '../lib/categorize'
import { displayName, nameKey } from '../lib/normalize'
import { BottomSheet, useToast } from '../ui/ui'

/** S11 Vorrat · S12 Basic bearbeiten */
export function PantryScreen({ ctx }: { ctx: Ctx }) {
  const toast = useToast()
  const basics = useLiveQuery(() => db.basics.where('household_id').equals(ctx.householdId).toArray(), [ctx.householdId])
  const entries = useLiveQuery(() => db.list_entries.where('household_id').equals(ctx.householdId).toArray(), [ctx.householdId]) ?? []
  const categories = useLiveQuery(() => db.categories.where('household_id').equals(ctx.householdId).toArray(), [ctx.householdId]) ?? []
  const memory = useLiveQuery(() => db.category_memory.where('household_id').equals(ctx.householdId).toArray(), [ctx.householdId]) ?? []
  const [editing, setEditing] = useState<Basic | 'new' | null>(null)

  const live = useMemo(() => (basics ?? []).filter((b) => !b.deleted).sort((a, b) => a.name.localeCompare(b.name, 'de')), [basics])
  const status = useMemo(() => basicStatus(live, entries), [live, entries])
  const empty = live.filter((b) => status.has(b.id))
  const stocked = live.filter((b) => !status.has(b.id))
  const liveCats = categories.filter((c) => !c.deleted).sort((a, b) => a.sort_order - b.sort_order)
  const sections = sectionsByCategory(stocked, liveCats, (b) => categoryFor(nameKey(b.name), liveCats, memory))

  const onEmpty = async (b: Basic) => {
    const undo = await markBasicEmpty(ctx, b)
    toast(`${b.name} steht auf der Liste`, { label: 'Rückgängig', run: () => void undo() })
  }
  const onAvailable = async (b: Basic) => {
    const undo = await markBasicAvailable(status.get(b.id) ?? [])
    toast(`${b.name} ist wieder da`, { label: 'Rückgängig', run: () => void undo() })
  }

  return (
    <div className="page">
      <header className="topbar">
        <h1>Vorrat</h1>
        <button className="icon-btn" aria-label="Basic hinzufügen" onClick={() => setEditing('new')}><Plus size={24} aria-hidden /></button>
      </header>

      {basics && live.length === 0 ? (
        <div className="empty">
          <div className="icon-circle"><Archive size={36} aria-hidden /></div>
          <p>Hier stehen eure Basics wie Salz und Öl.</p>
          <button className="btn btn-primary" onClick={() => setEditing('new')}><Plus size={18} aria-hidden /> Basic anlegen</button>
        </div>
      ) : (
        <>
          <p className="small muted" style={{ marginTop: 0 }}>Ist etwas leer? Antippen, dann kommt es auf die Liste. Sobald ihr es im Laden abhakt, ist es hier wieder da.</p>

          {empty.length > 0 && (
            <>
              <h2 className="section-title">Auf der Liste ({empty.length})</h2>
              <ul className="pantry-list">
                {empty.map((b) => (
                  <li key={b.id} className="pantry-row is-empty">
                    <button className="pantry-name" onClick={() => setEditing(b)}>
                      <span>{b.name}</span>
                      <span className="pantry-status"><ShoppingCart size={14} aria-hidden /> steht auf der Liste</span>
                    </button>
                    <button className="btn btn-secondary pantry-btn" onClick={() => void onAvailable(b)} aria-label={`${b.name} ist doch noch da`}>
                      Doch da
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h2 className="section-title">Im Vorrat ({stocked.length})</h2>
          {sections.map((s) => (
            <section key={s.id} aria-label={s.name}>
              <h3 className="cat-header">{s.name}</h3>
              <ul className="pantry-list">
                {s.items.map((b) => (
                  <li key={b.id} className="pantry-row">
                    <button className="pantry-name" onClick={() => setEditing(b)}>
                      <span>{b.name}</span>
                      {b.synonyms.length > 0 && <span className="pantry-syn">{b.synonyms.join(', ')}</span>}
                    </button>
                    <button className="btn btn-primary pantry-btn" onClick={() => void onEmpty(b)} aria-label={`${b.name} ist leer – auf die Liste`}>
                      Leer
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {stocked.length === 0 && <p className="small muted">Alles steht auf der Liste.</p>}
        </>
      )}

      {editing && (
        <BasicSheet ctx={ctx} categories={liveCats} memory={memory} basic={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)}
          onDeleted={(b, undo) => toast(`${b.name} entfernt`, { label: 'Rückgängig', run: () => void undo() })} />
      )}
    </div>
  )
}

function BasicSheet({ ctx, categories, memory, basic, onClose, onDeleted }: {
  ctx: Ctx; categories: Category[]; memory: CategoryMemory[]; basic?: Basic; onClose: () => void; onDeleted: (b: Basic, undo: () => Promise<void>) => void
}) {
  const [name, setName] = useState(basic?.name ?? '')
  const [synonyms, setSynonyms] = useState<string[]>(basic?.synonyms ?? [])
  const [syn, setSyn] = useState('')
  // Vorschlag folgt dem Namen, bis jemand selbst wählt
  const [picked, setPicked] = useState<string | null>(null)
  const categoryId = picked ?? categoryFor(nameKey(displayName(name)), categories, memory) ?? ''

  const addSyn = () => {
    const t = syn.trim()
    if (t && !synonyms.some((s) => s.toLowerCase() === t.toLowerCase())) setSynonyms([...synonyms, t])
    setSyn('')
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    // Was noch im Eingabefeld steht, zählt mit
    const all = syn.trim() ? [...synonyms, syn.trim()] : synonyms
    await saveBasic(ctx, { name, synonyms: all, categoryId: picked }, basic)
    onClose()
  }

  return (
    <BottomSheet title={basic ? 'Basic bearbeiten' : 'Neues Basic'} onClose={onClose}>
      <form onSubmit={save}>
        <div className="field">
          <label htmlFor="b-name">Name</label>
          <input id="b-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="z. B. Reis" />
        </div>
        <div className="field">
          <label htmlFor="b-cat">Kategorie</label>
          <select id="b-cat" className="input" value={categoryId} onChange={(e) => setPicked(e.target.value)}>
            {!categoryId && <option value="">Ohne Kategorie</option>}
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="b-syn">Andere Namen in Rezepten</label>
          <p className="xs muted" style={{ margin: '0 0 8px' }}>Damit z. B. „Basmatireis“ im Rezept als euer Reis erkannt wird.</p>
          {synonyms.length > 0 && (
            <ul className="syn-chips">
              {synonyms.map((s) => (
                <li key={s} className="chip">
                  {s}
                  <button type="button" aria-label={`${s} entfernen`} onClick={() => setSynonyms(synonyms.filter((x) => x !== s))}><X size={14} aria-hidden /></button>
                </li>
              ))}
            </ul>
          )}
          <div className="row" style={{ gap: 8 }}>
            <input id="b-syn" className="input" value={syn} onChange={(e) => setSyn(e.target.value)} placeholder="z. B. Basmatireis"
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addSyn() } }} enterKeyHint="enter" />
            <button type="button" className="icon-btn" aria-label="Namen hinzufügen" disabled={!syn.trim()} onClick={addSyn}><Plus size={22} aria-hidden /></button>
          </div>
        </div>
        <div className="sheet-actions">
          {basic && (
            <button type="button" className="btn btn-danger" onClick={async () => { const undo = await deleteBasic(basic); onClose(); onDeleted(basic, undo) }}>
              Entfernen
            </button>
          )}
          <button className="btn btn-primary" disabled={!name.trim()}><Check size={18} aria-hidden /> Speichern</button>
        </div>
      </form>
    </BottomSheet>
  )
}
