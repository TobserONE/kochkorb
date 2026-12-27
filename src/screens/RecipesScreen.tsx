import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, Check, ChefHat, Clock, ExternalLink, Heart, Minus, Pencil, Plus, Search, ShoppingCart, Trash2 } from 'lucide-react'
import { addRecipeToList, type Ctx } from '../data/actions'
import { db } from '../data/db'
import { takePendingRecipe, onRecipeLink } from '../data/draft'
import { deleteRecipe, photoUrl, toggleFavorite } from '../data/recipes'
import type { Recipe } from '../data/types'
import { ingredientText, scaleIngredients, type Ingredient } from '../lib/recipe'
import type { RecipeDraft } from '../lib/recipeLink'
import { buildPreview, type PreviewRow as PR } from '../lib/toList'
type PreviewRow = PR<Ingredient>
import { BottomSheet, useToast } from '../ui/ui'
import { RecipeEditor } from './RecipeEditor'

type Segment = 'alle' | 'favoriten'
type Overlay = { kind: 'local'; id: string } | { kind: 'edit'; id: string | null; draft?: RecipeDraft } | null

/** Overlay mit Zurück-Taste des Handys schließen. */
function useBackClose(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return
    history.pushState({ overlay: true }, '')
    const onPop = () => close()
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [open, close])
}

export function RecipesScreen({ ctx }: { ctx: Ctx }) {
  const [segment, setSegment] = useState<Segment>('alle')
  const [query, setQuery] = useState('')
  const [overlay, setOverlay] = useState<Overlay>(null)

  // Rezept aus einem Link (z. B. von Claude): vorausgefüllt öffnen, gespeichert wird erst per Knopf
  useEffect(() => {
    const open = () => {
      const draft = takePendingRecipe()
      if (draft) setOverlay({ kind: 'edit', id: null, draft })
    }
    open()
    return onRecipeLink(open)
  }, [])

  const recipes = useLiveQuery(() => db.recipes.where('household_id').equals(ctx.householdId).toArray(), [ctx.householdId]) ?? []
  // Alte Favoriten aus der früheren Online-Suche (nur Titel und Bild gespeichert) bleiben in der DB, aber unsichtbar
  const live = recipes.filter((r) => !r.deleted && r.source === 'eigen')

  const closeOverlay = useCallback(() => setOverlay(null), [])
  const back = () => history.back()
  useBackClose(overlay !== null, closeOverlay)

  if (overlay?.kind === 'edit') {
    const existing = overlay.id ? live.find((r) => r.id === overlay.id) : undefined
    return <RecipeEditor key={overlay.draft?.key ?? overlay.id ?? 'neu'} ctx={ctx} existing={existing} draft={overlay.draft} onDone={back} />
  }
  if (overlay?.kind === 'local') {
    return <RecipeDetail ctx={ctx} recipe={live.find((r) => r.id === overlay.id)} onBack={back}
      onEdit={(id) => { setOverlay({ kind: 'edit', id }) }} />
  }

  const q = query.trim().toLowerCase()
  const localList = live
    .filter((r) => segment === 'alle' || r.favorite)
    .filter((r) => !q || r.title.toLowerCase().includes(q))
    .sort((a, b) => a.title.localeCompare(b.title, 'de'))

  return (
    <div className="page">
      <header className="topbar">
        <h1>Rezepte</h1>
        <button className="icon-btn" aria-label="Eigenes Rezept anlegen" onClick={() => setOverlay({ kind: 'edit', id: null })}><Plus size={24} aria-hidden /></button>
      </header>

      <div className="segmented" role="tablist" aria-label="Rezepte filtern">
        {(['alle', 'favoriten'] as Segment[]).map((s) => (
          <button key={s} role="tab" aria-selected={segment === s} onClick={() => setSegment(s)}>
            {s === 'alle' ? 'Alle' : 'Favoriten'}
          </button>
        ))}
      </div>

      <form className="search" onSubmit={(e) => e.preventDefault()}>
        <Search size={20} aria-hidden />
        <label htmlFor="rsearch" className="sr-only">Rezepte suchen</label>
        <input id="rsearch" className="input" type="search" enterKeyHint="search" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="In euren Rezepten suchen" />
      </form>

      {localList.length ? (
          <div className="card-grid">
            {localList.map((r) => (
              <RecipeCard key={r.id} title={r.title} imagePath={r.image_path} favorite={r.favorite}
                onOpen={() => setOverlay({ kind: 'local', id: r.id })} />
            ))}
          </div>
        ) : (
          <div className="empty">
            <div className="icon-circle"><ChefHat size={36} aria-hidden /></div>
            <p>{q ? 'Kein Rezept passt zur Suche.' : segment === 'favoriten' ? 'Noch keine Favoriten. Tippt im Rezept auf das Herz.' : 'Euer erstes Rezept? Einfach einfügen oder diktieren.'}</p>
            {segment === 'alle' && !q && <button className="btn btn-primary" onClick={() => setOverlay({ kind: 'edit', id: null })}><Plus size={18} aria-hidden /> Rezept anlegen</button>}
          </div>
        )}
    </div>
  )
}

// ------------------------------------------------------------------ Karte
function usePhoto(imagePath: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (imagePath) photoUrl(imagePath).then(setUrl, () => setUrl(null))
    else setUrl(null)
  }, [imagePath])
  return url
}

function RecipeCard({ title, imagePath, favorite, onOpen }: { title: string; imagePath: string | null; favorite: boolean; onOpen: () => void }) {
  const url = usePhoto(imagePath)
  const [broken, setBroken] = useState(false)
  return (
    <button className="recipe-card" onClick={onOpen}>
      <div className="recipe-img">
        {url && !broken ? <img src={url} alt="" loading="lazy" onError={() => setBroken(true)} /> : <ChefHat size={36} aria-hidden />}
        {favorite && <span className="fav-badge" aria-label="Favorit"><Heart size={16} fill="currentColor" aria-hidden /></span>}
      </div>
      <span className="recipe-title">{title}</span>
    </button>
  )
}

// ------------------------------------------------------------------ Detail (S07)
function RecipeDetail({ ctx, recipe: view, onBack, onEdit }: {
  ctx: Ctx; recipe: Recipe | undefined; onBack: () => void; onEdit: (id: string) => void
}) {
  const toast = useToast()
  const [servings, setServings] = useState<number | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const photo = usePhoto(view?.image_path)
  const n = servings ?? view?.servings ?? 4
  const scaled = useMemo(() => (view ? scaleIngredients(view.ingredients, view.servings, n) : []), [view, n])

  return (
    <div className="page detail">
      <header className="topbar">
        <button className="icon-btn" aria-label="Zurück" onClick={onBack}><ArrowLeft size={24} aria-hidden /></button>
        <span style={{ flex: 1 }} />
        {view && (
          <button className="icon-btn" aria-label={view.favorite ? 'Aus Favoriten entfernen' : 'Als Favorit merken'} aria-pressed={view.favorite}
            onClick={async () => { const f = await toggleFavorite(view); toast(f ? 'Als Favorit gemerkt' : 'Aus Favoriten entfernt') }}>
            <Heart size={24} aria-hidden fill={view.favorite ? 'currentColor' : 'none'} color={view.favorite ? 'var(--color-danger)' : undefined} />
          </button>
        )}
        {view && (
          <>
            <button className="icon-btn" aria-label="Rezept bearbeiten" onClick={() => onEdit(view.id)}><Pencil size={22} aria-hidden /></button>
            <button className="icon-btn" aria-label="Rezept löschen" onClick={() => {
              if (confirm(`„${view.title}“ löschen?`)) { void deleteRecipe(view); onBack() }
            }}><Trash2 size={22} aria-hidden /></button>
          </>
        )}
      </header>

      {!view && <div className="empty"><p>Dieses Rezept gibt es nicht mehr.</p></div>}

      {view && (
        <article>
          {photo && <img className="detail-img" src={photo} alt="" />}
          <h1 className="detail-title">{view.title}</h1>
          {view.ready_minutes ? <p className="muted small row"><Clock size={16} aria-hidden /> {view.ready_minutes} Minuten</p> : null}

          <div className="servings" aria-label="Portionen">
            <button className="icon-btn" aria-label="Weniger Portionen" disabled={n <= 1} onClick={() => setServings(Math.max(1, n - 1))}><Minus size={22} aria-hidden /></button>
            <span aria-live="polite"><strong>{n}</strong> {n === 1 ? 'Portion' : 'Portionen'}</span>
            <button className="icon-btn" aria-label="Mehr Portionen" disabled={n >= 50} onClick={() => setServings(Math.min(50, n + 1))}><Plus size={22} aria-hidden /></button>
          </div>

          <button className="btn btn-primary btn-lg to-list" disabled={!scaled.length} onClick={() => setPreviewOpen(true)}>
            <ShoppingCart size={20} aria-hidden /> Auf die Einkaufsliste
          </button>

          <h2 className="section-title">Zutaten</h2>
          <ul className="ingredients">
            {scaled.map((i, k) => <li key={k}>{ingredientText(i)}</li>)}
          </ul>

          {view.steps.length > 0 && (
            <>
              <h2 className="section-title">Zubereitung</h2>
              <ol className="steps">{view.steps.map((s, k) => <li key={k}>{s}</li>)}</ol>
            </>
          )}

          {(view.attribution || view.source_url) && (
            <p className="xs muted">
              {view.attribution && <>Quelle: {view.attribution}{view.source_url ? ' · ' : ''}</>}
              {view.source_url && <a href={view.source_url} target="_blank" rel="noopener noreferrer">Originalrezept <ExternalLink size={12} aria-hidden /></a>}
            </p>
          )}
        </article>
      )}

      {view && previewOpen && (
        <ToListSheet ctx={ctx} title={view.title} recipeId={view.id} servings={n} ingredients={scaled}
          onClose={() => setPreviewOpen(false)} />
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Vorschau „Auf die Liste“ (S10)
function ToListSheet({ ctx, title, recipeId, servings, ingredients, onClose }: {
  ctx: Ctx; title: string; recipeId: string | null; servings: number
  ingredients: ReturnType<typeof scaleIngredients>; onClose: () => void
}) {
  const toast = useToast()
  const basics = useLiveQuery(() => db.basics.where('household_id').equals(ctx.householdId).toArray(), [ctx.householdId])
  const entries = useLiveQuery(() => db.list_entries.where('household_id').equals(ctx.householdId).toArray(), [ctx.householdId])
  const [picked, setPicked] = useState<Record<number, boolean>>({})
  const [busy, setBusy] = useState(false)

  // Vorschau einmal berechnen, sobald die Daten da sind – spätere Sync-Updates sollen die Auswahl nicht umwerfen.
  const [rows, setRows] = useState<PreviewRow[] | null>(null)
  useEffect(() => {
    if (rows || !basics || !entries) return
    setRows(buildPreview(ingredients, basics, entries))
  }, [rows, basics, entries, ingredients])

  const isOn = (r: PreviewRow) => picked[r.index] ?? r.selected
  const toggle = (r: PreviewRow) => setPicked((p) => ({ ...p, [r.index]: !isOn(r) }))
  const main = rows?.filter((r) => !r.basic) ?? []
  const basicRows = rows?.filter((r) => r.basic) ?? []
  const count = rows?.filter(isOn).length ?? 0

  const add = async () => {
    if (!rows || busy) return
    setBusy(true)
    const chosen = rows.filter(isOn).map((r) => ({
      amount: r.ingredient.amount, unit: r.ingredient.unit, name: r.ingredient.name, basicId: r.basic?.id ?? null,
    }))
    const res = await addRecipeToList(ctx, { id: recipeId, title }, chosen)
    onClose()
    toast(`${res.count} ${res.count === 1 ? 'Zutat' : 'Zutaten'} auf der Liste`, { label: 'Rückgängig', run: () => void res.undo() })
  }

  const row = (r: PreviewRow) => (
    <li key={r.index}>
      <button className={`pick${isOn(r) ? ' on' : ''}`} role="checkbox" aria-checked={isOn(r)} onClick={() => toggle(r)}>
        <span className="check" aria-hidden><Check size={18} strokeWidth={3} /></span>
        <span className="pick-text">
          <span>{ingredientText(r.ingredient)}</span>
          {r.onList !== null && <span className="pick-hint">steht schon auf der Liste{r.onList ? ` (${r.onList})` : ''}</span>}
        </span>
      </button>
    </li>
  )

  return (
    <BottomSheet title="Auf die Einkaufsliste" onClose={onClose}>
      <p className="small muted" style={{ marginTop: 0 }}>{title} · {servings} {servings === 1 ? 'Portion' : 'Portionen'}. Was ihr schon habt, einfach abwählen.</p>
      {!rows ? <span className="spinner" aria-label="Lädt" /> : (
        <>
          <ul className="pick-list">{main.map(row)}</ul>
          {basicRows.length > 0 && (
            <>
              <h3 className="pick-group">Brauchst du davon etwas?</h3>
              <p className="xs muted" style={{ margin: '0 0 8px' }}>Vorrat wie Salz und Öl ist abgewählt.</p>
              <ul className="pick-list">{basicRows.map(row)}</ul>
            </>
          )}
        </>
      )}
      <div className="sheet-actions sticky-actions">
        <button className="btn btn-secondary" onClick={onClose}>Abbrechen</button>
        <button className="btn btn-primary" disabled={!count || busy} onClick={add}>
          {count ? `${count} hinzufügen` : 'Nichts gewählt'}
        </button>
      </div>
    </BottomSheet>
  )
}
