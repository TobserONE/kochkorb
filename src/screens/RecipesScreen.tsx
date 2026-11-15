import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, ChefHat, Clock, ExternalLink, Heart, Minus, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import type { Ctx } from '../data/actions'
import { db } from '../data/db'
import {
  deleteRecipe, loadApiRecipe, photoUrl, searchRecipes, toggleFavorite, viewFromLocal,
  type RecipeView, type SearchHit,
} from '../data/recipes'
import type { Recipe } from '../data/types'
import { ingredientText, scaleIngredients } from '../lib/recipe'
import { useToast } from '../ui/ui'
import { RecipeEditor } from './RecipeEditor'

type Segment = 'entdecken' | 'favoriten' | 'eigene'
type Overlay = { kind: 'api'; id: number; title: string } | { kind: 'local'; id: string } | { kind: 'edit'; id: string | null } | null

const IDEAS = ['Pasta', 'Curry', 'Suppe', 'Auflauf', 'Salat', 'Risotto', 'Chili', 'Kuchen']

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
  const [segment, setSegment] = useState<Segment>('entdecken')
  // Jedes Segment merkt sich seine eigene Suche – „Pasta“ in Entdecken filtert nicht die Favoriten.
  const [queries, setQueries] = useState<Record<Segment, string>>({ entdecken: '', favoriten: '', eigene: '' })
  const query = queries[segment]
  const setQuery = (v: string) => setQueries((qs) => ({ ...qs, [segment]: v }))
  const [submitted, setSubmitted] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [overlay, setOverlay] = useState<Overlay>(null)

  const recipes = useLiveQuery(() => db.recipes.where('household_id').equals(ctx.householdId).toArray(), [ctx.householdId]) ?? []
  const live = recipes.filter((r) => !r.deleted)
  const favExternal = useMemo(() => new Set(live.filter((r) => r.favorite && r.external_id).map((r) => r.external_id!)), [live])

  const runSearch = async (q: string, offset = 0) => {
    setSubmitted(q)
    setLoading(true); setError(null)
    try {
      const r = await searchRecipes(q, offset)
      setHits(offset ? [...hits, ...r.results] : r.results)
      setTotal(r.total)
    } catch (e) { setError((e as Error).message) } finally { setLoading(false) }
  }

  const closeOverlay = useCallback(() => setOverlay(null), [])
  const back = () => history.back()
  useBackClose(overlay !== null, closeOverlay)

  if (overlay?.kind === 'edit') {
    const existing = overlay.id ? live.find((r) => r.id === overlay.id) : undefined
    return <RecipeEditor ctx={ctx} existing={existing} onDone={back} />
  }
  if (overlay?.kind === 'api' || overlay?.kind === 'local') {
    return <RecipeDetail ctx={ctx} overlay={overlay} recipes={live} onBack={back}
      onEdit={(id) => { setOverlay({ kind: 'edit', id }) }} />
  }

  const q = query.trim().toLowerCase()
  const localList = live
    .filter((r) => (segment === 'favoriten' ? r.favorite : r.source === 'eigen'))
    .filter((r) => !q || r.title.toLowerCase().includes(q))
    .sort((a, b) => a.title.localeCompare(b.title, 'de'))

  return (
    <div className="page">
      <header className="topbar">
        <h1>Rezepte</h1>
        <button className="icon-btn" aria-label="Eigenes Rezept anlegen" onClick={() => setOverlay({ kind: 'edit', id: null })}><Plus size={24} aria-hidden /></button>
      </header>

      <div className="segmented" role="tablist" aria-label="Rezeptquelle">
        {(['entdecken', 'favoriten', 'eigene'] as Segment[]).map((s) => (
          <button key={s} role="tab" aria-selected={segment === s} onClick={() => setSegment(s)}>
            {s === 'entdecken' ? 'Entdecken' : s === 'favoriten' ? 'Favoriten' : 'Eigene'}
          </button>
        ))}
      </div>

      <form className="search" onSubmit={(e) => { e.preventDefault(); if (segment === 'entdecken' && query.trim()) void runSearch(query.trim()) }}>
        <Search size={20} aria-hidden />
        <label htmlFor="rsearch" className="sr-only">Rezepte suchen</label>
        <input id="rsearch" className="input" type="search" enterKeyHint="search" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder={segment === 'entdecken' ? 'Was wollt ihr kochen?' : 'In euren Rezepten suchen'} />
      </form>

      {segment === 'entdecken' && (
        <>
          {!submitted && !loading && (
            <div className="ideas">
              {IDEAS.map((i) => <button key={i} className="chip-btn" onClick={() => { setQuery(i); void runSearch(i) }}>{i}</button>)}
            </div>
          )}
          {error && <p className="error-text" role="alert">{error}</p>}
          {submitted && !loading && !error && hits.length === 0 && (
            <div className="empty"><p>Nichts gefunden für „{submitted}“. Probier ein anderes Wort.</p></div>
          )}
          <div className="card-grid">
            {hits.map((h) => (
              <RecipeCard key={h.id} title={h.title} image={h.image} favorite={favExternal.has(String(h.id))}
                onOpen={() => setOverlay({ kind: 'api', id: h.id, title: h.title })} />
            ))}
          </div>
          {loading && <div className="empty" aria-busy="true"><span className="spinner" aria-label="Lädt" /></div>}
          {!loading && hits.length > 0 && hits.length < total && (
            <button className="btn btn-secondary btn-lg" onClick={() => void runSearch(submitted, hits.length)}>Mehr laden</button>
          )}
          {hits.length > 0 && <p className="xs muted">Rezeptdaten: spoonacular.com, automatisch übersetzt.</p>}
        </>
      )}

      {segment !== 'entdecken' && (
        localList.length ? (
          <div className="card-grid">
            {localList.map((r) => (
              <RecipeCard key={r.id} title={r.title} image={r.image_url} imagePath={r.image_path} favorite={r.favorite}
                onOpen={() => setOverlay({ kind: 'local', id: r.id })} />
            ))}
          </div>
        ) : (
          <div className="empty">
            <div className="icon-circle"><ChefHat size={36} aria-hidden /></div>
            <p>{q ? 'Kein Rezept passt zur Suche.' : segment === 'favoriten' ? 'Noch keine Favoriten – such dir was Leckeres.' : 'Euer erstes eigenes Rezept? Einfach einfügen.'}</p>
            {segment === 'eigene' && !q && <button className="btn btn-primary" onClick={() => setOverlay({ kind: 'edit', id: null })}><Plus size={18} aria-hidden /> Rezept anlegen</button>}
          </div>
        )
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Karte
function usePhoto(imagePath: string | null | undefined, image: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(image ?? null)
  useEffect(() => {
    if (imagePath) photoUrl(imagePath).then(setUrl, () => setUrl(null))
    else setUrl(image ?? null)
  }, [imagePath, image])
  return url
}

function RecipeCard({ title, image, imagePath, favorite, onOpen }: { title: string; image: string | null; imagePath?: string | null; favorite: boolean; onOpen: () => void }) {
  const url = usePhoto(imagePath, image)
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
function RecipeDetail({ ctx, overlay, recipes, onBack, onEdit }: {
  ctx: Ctx; overlay: { kind: 'api'; id: number; title: string } | { kind: 'local'; id: string }
  recipes: Recipe[]; onBack: () => void; onEdit: (id: string) => void
}) {
  const toast = useToast()
  const [apiView, setApiView] = useState<RecipeView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [servings, setServings] = useState<number | null>(null)

  const localRow = overlay.kind === 'local'
    ? recipes.find((r) => r.id === overlay.id)
    : recipes.find((r) => r.external_id === String(overlay.id) && r.source === 'spoonacular')

  useEffect(() => {
    if (overlay.kind !== 'api' || localRow) return
    loadApiRecipe(overlay.id).then(setApiView, (e) => setError((e as Error).message))
  }, [overlay, localRow])

  const view = localRow ? viewFromLocal(localRow) : apiView
  const photo = usePhoto(view?.imagePath, view?.image)
  const n = servings ?? view?.servings ?? 4
  const scaled = useMemo(() => (view ? scaleIngredients(view.ingredients, view.servings, n) : []), [view, n])

  return (
    <div className="page detail">
      <header className="topbar">
        <button className="icon-btn" aria-label="Zurück" onClick={onBack}><ArrowLeft size={24} aria-hidden /></button>
        <span style={{ flex: 1 }} />
        {view && (
          <button className="icon-btn" aria-label={view.favorite ? 'Aus Favoriten entfernen' : 'Als Favorit merken'} aria-pressed={view.favorite}
            onClick={async () => { const f = await toggleFavorite(ctx, view); toast(f ? 'Als Favorit gemerkt' : 'Aus Favoriten entfernt') }}>
            <Heart size={24} aria-hidden fill={view.favorite ? 'currentColor' : 'none'} color={view.favorite ? 'var(--color-danger)' : undefined} />
          </button>
        )}
        {localRow?.source === 'eigen' && (
          <>
            <button className="icon-btn" aria-label="Rezept bearbeiten" onClick={() => onEdit(localRow.id)}><Pencil size={22} aria-hidden /></button>
            <button className="icon-btn" aria-label="Rezept löschen" onClick={() => {
              if (confirm(`„${localRow.title}“ löschen?`)) { void deleteRecipe(localRow); onBack() }
            }}><Trash2 size={22} aria-hidden /></button>
          </>
        )}
      </header>

      {!view && !error && <div className="empty" aria-busy="true"><span className="spinner" aria-label="Lädt" /><p className="muted small">{overlay.kind === 'api' ? overlay.title : ''}</p></div>}
      {error && <p className="error-text" role="alert">{error}</p>}

      {view && (
        <article>
          {photo && <img className="detail-img" src={photo} alt="" />}
          <h1 className="detail-title">{view.title}</h1>
          {view.readyMinutes ? <p className="muted small row"><Clock size={16} aria-hidden /> {view.readyMinutes} Minuten</p> : null}

          <div className="servings" aria-label="Portionen">
            <button className="icon-btn" aria-label="Weniger Portionen" disabled={n <= 1} onClick={() => setServings(Math.max(1, n - 1))}><Minus size={22} aria-hidden /></button>
            <span aria-live="polite"><strong>{n}</strong> {n === 1 ? 'Portion' : 'Portionen'}</span>
            <button className="icon-btn" aria-label="Mehr Portionen" disabled={n >= 50} onClick={() => setServings(Math.min(50, n + 1))}><Plus size={22} aria-hidden /></button>
          </div>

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

          {(view.attribution || view.sourceUrl) && (
            <p className="xs muted">
              {view.attribution}{view.attribution && view.sourceUrl ? ' · ' : ''}
              {view.sourceUrl && <a href={view.sourceUrl} target="_blank" rel="noopener noreferrer">Originalrezept <ExternalLink size={12} aria-hidden /></a>}
              {view.source === 'spoonacular' ? ' · automatisch übersetzt' : ''}
            </p>
          )}
        </article>
      )}
    </div>
  )
}
