import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Camera, ClipboardPaste, X } from 'lucide-react'
import type { Ctx } from '../data/actions'
import { photoUrl, saveOwnRecipe, uploadRecipePhoto } from '../data/recipes'
import type { Recipe } from '../data/types'
import { parseIngredientBlock } from '../lib/parse'
import { importRecipeText, ingredientText } from '../lib/recipe'
import { formatQuantity } from '../lib/units'
import { BottomSheet, useToast } from '../ui/ui'

/** S08 Rezept anlegen/bearbeiten + S09 Text-Import */
export function RecipeEditor({ ctx, existing, onDone }: { ctx: Ctx; existing?: Recipe; onDone: () => void }) {
  const toast = useToast()
  const [title, setTitle] = useState(existing?.title ?? '')
  const [servings, setServings] = useState(existing?.servings ?? 4)
  const [minutes, setMinutes] = useState(existing?.ready_minutes ? String(existing.ready_minutes) : '')
  const [ingText, setIngText] = useState(() =>
    (existing?.ingredients ?? []).map((i) => [formatQuantity(i.amount, i.unit), i.name].filter(Boolean).join(' ') + (i.note ? `, ${i.note}` : '')).join('\n'))
  const [stepText, setStepText] = useState((existing?.steps ?? []).join('\n\n'))
  const [imagePath, setImagePath] = useState<string | null>(existing?.image_path ?? null)
  const [preview, setPreview] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (file) { const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u) }
    if (imagePath) { photoUrl(imagePath).then(setPreview, () => setPreview(null)) } else setPreview(null)
  }, [file, imagePath])

  const parsed = useMemo(() => parseIngredientBlock(ingText), [ingText])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) { setError('Bitte gib dem Rezept einen Namen.'); return }
    if (!parsed.length) { setError('Bitte mindestens eine Zutat eintragen.'); return }
    setBusy(true); setError(null)
    try {
      const id = existing?.id ?? crypto.randomUUID()
      let path = imagePath
      if (file) path = await uploadRecipePhoto(ctx, id, file)
      const steps = stepText.split(/\n\s*\n|\n(?=\s*\d+[.)]\s)/).map((s) => s.replace(/^\s*\d+[.)]\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean)
      await saveOwnRecipe(ctx, {
        title, servings, readyMinutes: minutes ? Number(minutes) : null,
        ingredients: parsed.map((p) => ({ amount: p.amount, unit: p.unit, name: p.name, note: p.note })),
        steps, imagePath: path, sourceUrl: existing?.source_url ?? null,
      }, existing, id)
      toast('Rezept gespeichert')
      onDone()
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="page">
      <header className="topbar">
        <button className="icon-btn" aria-label="Abbrechen" onClick={onDone}><ArrowLeft size={24} aria-hidden /></button>
        <h1 style={{ fontSize: 'var(--text-lg)' }}>{existing ? 'Rezept bearbeiten' : 'Neues Rezept'}</h1>
      </header>

      <button className="btn btn-secondary btn-lg" style={{ marginBottom: 16 }} onClick={() => setImportOpen(true)}>
        <ClipboardPaste size={20} aria-hidden /> Ganzes Rezept aus Text einfügen
      </button>

      <form onSubmit={save}>
        <div className="field">
          <label htmlFor="r-title">Name</label>
          <input id="r-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
        </div>

        <div className="field">
          <span className="small" style={{ fontWeight: 600 }}>Foto (optional)</span>
          {preview ? (
            <div className="photo-preview">
              <img src={preview} alt="Vorschau" />
              <button type="button" className="icon-btn" aria-label="Foto entfernen" onClick={() => { setFile(null); setImagePath(null) }}><X size={20} aria-hidden /></button>
            </div>
          ) : (
            <label className="btn btn-secondary photo-pick">
              <Camera size={20} aria-hidden /> Foto wählen
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
          )}
        </div>

        <div className="row" style={{ gap: 12 }}>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="r-serv">Portionen</label>
            <input id="r-serv" className="input" type="number" inputMode="numeric" min={1} max={100} value={servings}
              onChange={(e) => setServings(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} />
          </div>
          <div className="field" style={{ flex: 1 }}>
            <label htmlFor="r-min">Minuten (optional)</label>
            <input id="r-min" className="input" type="number" inputMode="numeric" min={0} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </div>
        </div>

        <div className="field">
          <label htmlFor="r-ing">Zutaten – eine pro Zeile</label>
          <textarea id="r-ing" className="input textarea" rows={7} value={ingText} onChange={(e) => setIngText(e.target.value)}
            placeholder={'500 g Spaghetti\n2 Zehen Knoblauch\n1 Dose Tomaten\nSalz'} />
          {parsed.length > 0 && (
            <ul className="parsed">
              {parsed.map((p, k) => <li key={k}><span>{ingredientText(p)}</span></li>)}
            </ul>
          )}
        </div>

        <div className="field">
          <label htmlFor="r-steps">Zubereitung – Schritte durch Leerzeile trennen</label>
          <textarea id="r-steps" className="input textarea" rows={7} value={stepText} onChange={(e) => setStepText(e.target.value)} />
        </div>

        {error && <p className="error-text" role="alert">{error}</p>}
        <button className="btn btn-primary btn-lg" disabled={busy}>{busy ? <span className="spinner" aria-hidden /> : null} Speichern</button>
      </form>

      {importOpen && <ImportSheet onClose={() => setImportOpen(false)} onImport={(r) => {
        if (r.title && !title) setTitle(r.title)
        if (r.servings) setServings(r.servings)
        if (r.ingredients.length) setIngText(r.ingredients.map((p) => [formatQuantity(p.amount, p.unit), p.name].filter(Boolean).join(' ') + (p.note ? `, ${p.note}` : '')).join('\n'))
        if (r.steps.length) setStepText(r.steps.join('\n\n'))
        setImportOpen(false)
        toast(`${r.ingredients.length} Zutaten und ${r.steps.length} Schritte übernommen – bitte kurz prüfen`)
      }} />}
    </div>
  )
}

function ImportSheet({ onClose, onImport }: { onClose: () => void; onImport: (r: ReturnType<typeof importRecipeText>) => void }) {
  const [text, setText] = useState('')
  const r = useMemo(() => importRecipeText(text), [text])
  return (
    <BottomSheet title="Rezept aus Text einfügen" onClose={onClose}>
      <p className="small muted" style={{ marginTop: 0 }}>Kopiere Name, Zutaten und Zubereitung z. B. aus einer Rezeptseite und füge alles hier ein. Die App erkennt Mengen und Einheiten.</p>
      <textarea className="input textarea" rows={10} value={text} onChange={(e) => setText(e.target.value)} aria-label="Rezepttext" autoFocus />
      {text.trim() && (
        <p className="small">Erkannt: <strong>{r.title ?? 'ohne Namen'}</strong> · {r.ingredients.length} Zutaten · {r.steps.length} Schritte{r.servings ? ` · ${r.servings} Portionen` : ''}</p>
      )}
      <div className="sheet-actions">
        <button className="btn btn-secondary" onClick={onClose}>Abbrechen</button>
        <button className="btn btn-primary" disabled={!r.ingredients.length && !r.steps.length} onClick={() => onImport(r)}>Übernehmen</button>
      </div>
    </BottomSheet>
  )
}
