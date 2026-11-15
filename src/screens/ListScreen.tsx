import { useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Archive, Check, ChevronDown, ChevronUp, ListChecks, Pencil, Plus, Trash2 } from 'lucide-react'
import { addFromText, deleteGroup, editGroup, finishShopping, setChecked, type Ctx } from '../data/actions'
import { db } from '../data/db'
import { engine } from '../data/session'
import type { Category, ListEntry } from '../data/types'
import { breakdown, groupEntries, type Group } from '../lib/merge'
import { parseLine } from '../lib/parse'
import { nameKey } from '../lib/normalize'
import { formatQuantity } from '../lib/units'
import { BottomSheet, SyncIndicator, useToast } from '../ui/ui'

type G = Group<ListEntry>

export function ListScreen({ ctx }: { ctx: Ctx }) {
  const toast = useToast()
  const entries = useLiveQuery(() => db.list_entries.where('household_id').equals(ctx.householdId).toArray(), [ctx.householdId]) ?? []
  const categories = useLiveQuery(() => db.categories.where('household_id').equals(ctx.householdId).toArray(), [ctx.householdId]) ?? []
  const pendingKeys = useLiveQuery(async () => new Set((await db.outbox.toArray()).filter((o) => o.table === 'list_entries').map((o) => o.key)), []) ?? new Set<string>()
  const [editing, setEditing] = useState<G | null>(null)
  const [cartOpen, setCartOpen] = useState(false)

  const { open, checked } = useMemo(() => groupEntries(entries), [entries])
  const liveCats = useMemo(() => categories.filter((c) => !c.deleted).sort((a, b) => a.sort_order - b.sort_order), [categories])

  const sections = useMemo(() => {
    const byCat = new Map<string, G[]>()
    for (const g of open) {
      const k = g.categoryId && liveCats.some((c) => c.id === g.categoryId) ? g.categoryId : 'none'
      if (!byCat.has(k)) byCat.set(k, [])
      byCat.get(k)!.push(g)
    }
    const out: { id: string; name: string; groups: G[] }[] = []
    for (const c of liveCats) if (byCat.has(c.id)) out.push({ id: c.id, name: c.name, groups: byCat.get(c.id)! })
    if (byCat.has('none')) out.push({ id: 'none', name: 'Ohne Kategorie', groups: byCat.get('none')! })
    return out
  }, [open, liveCats])

  // Vorschläge: bisher verwendete Namen, häufigste zuerst
  const history = useMemo(() => {
    const count = new Map<string, { name: string; n: number }>()
    for (const e of entries) {
      const c = count.get(e.name_key)
      if (c) c.n++
      else count.set(e.name_key, { name: e.name, n: 1 })
    }
    return [...count.values()].sort((a, b) => b.n - a.n).map((x) => x.name)
  }, [entries])
  const openKeys = useMemo(() => new Set(open.map((g) => g.key)), [open])

  const onDelete = async (g: G) => {
    const undo = await deleteGroup(g)
    toast(`„${g.name}“ gelöscht`, { label: 'Rückgängig', run: () => void undo() })
  }

  const onFinish = async () => {
    const done = entries.filter((e) => e.checked_at && !e.deleted)
    const n = await finishShopping(entries)
    setCartOpen(false)
    toast(`${n} ${n === 1 ? 'Eintrag' : 'Einträge'} weggeräumt`, {
      label: 'Rückgängig',
      run: () => void engine.write('list_entries', done.map((e) => ({ ...e, deleted: false }))),
    })
  }

  return (
    <div className="page">
      <header className="topbar">
        <h1>Einkaufsliste</h1>
        <SyncIndicator onRetry={() => void engine.sync()} />
      </header>

      <QuickAdd ctx={ctx} history={history} openKeys={openKeys} />

      {open.length === 0 && (
        <div className="empty">
          <div className="icon-circle"><ListChecks size={36} aria-hidden /></div>
          <p>{checked.length ? 'Alles im Wagen. Gut gemacht!' : 'Alles erledigt. Was fehlt euch?'}</p>
        </div>
      )}

      {sections.map((s) => (
        <section key={s.id} aria-label={s.name}>
          <h2 className="cat-header">{s.name}</h2>
          <ul className="items">
            {s.groups.map((g) => (
              <ItemRow key={g.key} group={g} pending={g.entries.some((e) => pendingKeys.has(e.id))}
                onToggle={() => void setChecked(ctx, g, true)} onEdit={() => setEditing(g)} onDelete={() => void onDelete(g)} />
            ))}
          </ul>
        </section>
      ))}

      {checked.length > 0 && (
        <section className="cart">
          <button className="cart-toggle" aria-expanded={cartOpen} onClick={() => setCartOpen((o) => !o)}>
            <span>Im Wagen ({checked.length})</span>
            {cartOpen ? <ChevronUp size={20} aria-hidden /> : <ChevronDown size={20} aria-hidden />}
          </button>
          {cartOpen && (
            <>
              <ul className="items">
                {checked.map((g) => (
                  <ItemRow key={g.key} group={g} pending={false}
                    onToggle={() => void setChecked(ctx, g, false)} onEdit={() => setEditing(g)} onDelete={() => void onDelete(g)} />
                ))}
              </ul>
              <button className="btn btn-secondary btn-lg finish" onClick={() => void onFinish()}>Einkauf abschließen</button>
            </>
          )}
        </section>
      )}

      {editing && (
        <EditSheet ctx={ctx} group={editing} categories={liveCats} onClose={() => setEditing(null)} onDelete={() => { void onDelete(editing); setEditing(null) }} />
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Schnelleingabe
function QuickAdd({ ctx, history, openKeys }: { ctx: Ctx; history: string[]; openKeys: Set<string> }) {
  const [text, setText] = useState('')
  const [sel, setSel] = useState(-1)
  const [focused, setFocused] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const parsed = text.trim() ? parseLine(text) : null

  const suggestions = useMemo(() => {
    if (!parsed?.name || parsed.name.length < 1) return []
    const q = parsed.name.toLowerCase()
    return history.filter((h) => h.toLowerCase().startsWith(q) && h.toLowerCase() !== q).slice(0, 5)
  }, [parsed?.name, history])

  const submit = async (value: string) => {
    // Sofort leeren – wer schnell weitertippt, darf nicht vom Speichern überholt werden
    setText('')
    setSel(-1)
    inputRef.current?.focus()
    const e = await addFromText(ctx, value)
    if (!e) setText(value)
  }

  const pick = (name: string) => {
    // Menge aus dem Getippten behalten: "2 Mi" → "2 Milch"
    const prefix = parsed && parsed.amount != null ? `${formatQuantity(parsed.amount, parsed.unit)} ` : ''
    void submit(prefix + name)
  }

  const showList = focused && suggestions.length > 0
  return (
    <div className="quickadd">
      <form onSubmit={(e) => { e.preventDefault(); if (sel >= 0 && suggestions[sel]) pick(suggestions[sel]); else if (text.trim()) void submit(text) }}>
        <label htmlFor="quickadd" className="sr-only">Eintrag hinzufügen</label>
        <input
          id="quickadd" ref={inputRef} className="input" value={text} placeholder="z. B. 500 g Hack"
          autoComplete="off" enterKeyHint="done" role="combobox" aria-expanded={showList} aria-controls="qa-list"
          aria-activedescendant={sel >= 0 ? `qa-${sel}` : undefined}
          onChange={(e) => { setText(e.target.value); setSel(-1) }}
          onFocus={() => setFocused(true)} onBlur={() => setTimeout(() => setFocused(false), 150)}
          onKeyDown={(e) => {
            if (!showList) return
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, suggestions.length - 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, -1)) }
          }}
        />
        <button className="btn btn-primary add-btn" aria-label="Hinzufügen" disabled={!text.trim()}><Plus size={26} aria-hidden /></button>
      </form>
      {parsed && parsed.name && (parsed.amount != null || openKeys.has(nameKey(parsed.name))) && (
        <p className="hint xs muted" aria-live="polite">
          {parsed.amount != null ? `${formatQuantity(parsed.amount, parsed.unit)} · ${parsed.name}` : parsed.name}
          {openKeys.has(nameKey(parsed.name)) ? ' – kommt zum vorhandenen Eintrag dazu' : ''}
        </p>
      )}
      {showList && (
        <ul className="suggestions" id="qa-list" role="listbox">
          {suggestions.map((s, i) => (
            <li key={s} id={`qa-${i}`} role="option" aria-selected={i === sel} onMouseDown={(e) => { e.preventDefault(); pick(s) }}>{s}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Zeile mit Wischen
function ItemRow({ group, pending, onToggle, onEdit, onDelete }: {
  group: G; pending: boolean; onToggle: () => void; onEdit: () => void; onDelete: () => void
}) {
  const [dx, setDx] = useState(0)
  const start = useRef<{ x: number; y: number; id: number } | null>(null)
  const swiping = useRef(false)
  const pressTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const longPressed = useRef(false)

  const onPointerDown = (e: React.PointerEvent) => {
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
    swiping.current = false
    longPressed.current = false
    pressTimer.current = setTimeout(() => { longPressed.current = true; onEdit() }, 550)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (!start.current) return
    const mx = e.clientX - start.current.x
    const my = e.clientY - start.current.y
    if (Math.abs(mx) > 8 || Math.abs(my) > 8) clearTimeout(pressTimer.current)
    if (!swiping.current && Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.5 && mx < 0) {
      swiping.current = true
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    }
    if (swiping.current) setDx(Math.min(0, mx))
  }
  const end = () => {
    clearTimeout(pressTimer.current)
    if (swiping.current) {
      if (dx < -110) onDelete()
      setDx(0)
    }
    start.current = null
  }

  const meta = [group.quantityText].filter(Boolean)
  return (
    <li className="item-wrap">
      {dx < 0 && <div className="swipe-bg" aria-hidden><Trash2 size={22} /></div>}
      <div
        className={`item${group.checked ? ' done' : ''}`}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: dx ? 'none' : 'transform 200ms var(--ease)' }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={end} onPointerCancel={end}
      >
        <button
          className="item-main" role="checkbox" aria-checked={group.checked}
          onClick={(e) => {
            if (swiping.current || longPressed.current) { e.preventDefault(); return }
            onToggle()
          }}
        >
          <span className="check" aria-hidden><Check size={18} strokeWidth={3} /></span>
          <span className="item-text">
            <span className="item-name">{group.name}{group.basicId && <Archive size={14} className="basic-icon" aria-label="aus dem Vorrat" />}</span>
            {(meta.length > 0 || group.recipes.length > 0) && (
              <span className="item-meta">
                {meta.join(' · ')}
                {meta.length > 0 && group.recipes.length > 0 ? ' · ' : ''}
                {group.recipes.map((r) => <span key={r.title} className="chip">{r.title}</span>)}
              </span>
            )}
          </span>
        </button>
        {pending && <span className="pending-dot" title="Noch nicht abgeglichen" aria-label="Noch nicht abgeglichen" />}
        <button className="icon-btn" aria-label={`${group.name} bearbeiten`} onClick={onEdit}><Pencil size={18} aria-hidden /></button>
      </div>
    </li>
  )
}

// ------------------------------------------------------------------ Bearbeiten (S05)
function EditSheet({ ctx, group, categories, onClose, onDelete }: {
  ctx: Ctx; group: G; categories: Category[]; onClose: () => void; onDelete: () => void
}) {
  const [name, setName] = useState(group.name)
  const [quantity, setQuantity] = useState(group.quantityText)
  const [categoryId, setCategoryId] = useState(group.categoryId ?? '')
  const parts = breakdown(group)
  const merged = group.entries.length > 1

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    await editGroup(ctx, group, {
      name, quantity, quantityChanged: quantity.trim() !== group.quantityText.trim(), categoryId: categoryId || null,
    })
    onClose()
  }

  return (
    <BottomSheet title="Eintrag bearbeiten" onClose={onClose}>
      <form onSubmit={save}>
        <div className="field">
          <label htmlFor="ed-name">Name</label>
          <input id="ed-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </div>
        <div className="field">
          <label htmlFor="ed-qty">Menge</label>
          <input id="ed-qty" className="input" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="z. B. 500 g, 2, 1 Bund" />
          {merged && <span className="xs muted">Eine neue Menge ersetzt die zusammengeführten Mengen.</span>}
        </div>
        {parts.length > 1 || group.recipes.length > 0 ? (
          <>
            <div className="small" style={{ fontWeight: 600, marginBottom: 4 }}>Zusammengesetzt aus</div>
            <ul className="breakdown">
              {parts.map((p) => <li key={p.label}><span>{p.label}</span><span className="muted">{p.quantity || '–'}</span></li>)}
            </ul>
          </>
        ) : null}
        <div className="field">
          <label htmlFor="ed-cat">Kategorie</label>
          <select id="ed-cat" className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Ohne Kategorie</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="sheet-actions">
          <button type="button" className="btn btn-danger" onClick={onDelete}><Trash2 size={18} aria-hidden /> Löschen</button>
          <button className="btn btn-primary">Speichern</button>
        </div>
      </form>
    </BottomSheet>
  )
}
