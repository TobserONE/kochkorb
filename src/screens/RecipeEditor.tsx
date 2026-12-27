import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Camera, Copy, X } from 'lucide-react'
import type { Ctx } from '../data/actions'
import { photoUrl, saveOwnRecipe, uploadRecipePhoto } from '../data/recipes'
import type { Recipe } from '../data/types'
import { parseIngredientBlock } from '../lib/parse'
import { ingredientLine, ingredientText } from '../lib/recipe'
import { claudeInstructions, draftFromText, type RecipeDraft } from '../lib/recipeLink'
import { useToast } from '../ui/ui'

interface Props { ctx: Ctx; existing?: Recipe; draft?: RecipeDraft; onDone: () => void }

/** S08/S09: Neues Rezept startet mit einem Textfeld, danach Prüfen im Formular. Bearbeiten und Rezept-Links öffnen direkt das Formular. */
export function RecipeEditor({ ctx, existing, draft: linked, onDone }: Props) {
  const [text, setText] = useState('')
  const [draft, setDraft] = useState<RecipeDraft | null>(linked ?? null)
  const [manual, setManual] = useState(false)
  if (!existing && !draft && !manual) {
    return <RecipeTextStep text={text} setText={setText} onNext={setDraft} onManual={() => setManual(true)} onCancel={onDone} />
  }
  return <RecipeForm ctx={ctx} existing={existing} draft={draft ?? undefined} onDone={onDone}
    onBack={existing || linked ? onDone : () => { setDraft(null); setManual(false) }} />
}

function RecipeTextStep({ text, setText, onNext, onManual, onCancel }: {
  text: string; setText: (t: string) => void; onNext: (d: RecipeDraft) => void; onManual: () => void; onCancel: () => void
}) {
  const toast = useToast()
  const draft = useMemo(() => draftFromText(text), [text])
  const nIng = parseIngredientBlock(draft.ingredientText).length
  const nSteps = draft.stepText ? draft.stepText.split('\n\n').length : 0

  const copyInstructions = async () => {
    try {
      await navigator.clipboard.writeText(claudeInstructions(location.origin + import.meta.env.BASE_URL))
      toast('Anleitung kopiert – jetzt bei Claude einfügen')
    } catch { toast('Kopieren hat nicht geklappt') }
  }

  return (
    <div className="page">
      <header className="topbar">
        <button className="icon-btn" aria-label="Abbrechen" onClick={onCancel}><ArrowLeft size={24} aria-hidden /></button>
        <h1 style={{ fontSize: 'var(--text-lg)' }}>Neues Rezept</h1>
      </header>
      <form onSubmit={(e) => { e.preventDefault(); if (nIng || nSteps) onNext(draft) }}>
        <div className="field">
          <label htmlFor="r-text">Rezept einfügen oder diktieren</label>
          <textarea id="r-text" className="input textarea" rows={11} value={text} onChange={(e) => setText(e.target.value)} autoFocus
            aria-describedby="r-text-hint" placeholder={'Pfannkuchen für 4 Personen\n\nZutaten\n250 g Mehl\n3 Eier\n\nZubereitung\nAlles verrühren …'} />
          <p id="r-text-hint" className="small muted" style={{ margin: '8px 0 0' }}>Beim Diktieren die Wörter „Zutaten“ und „Zubereitung“ mitsprechen, dann sortiert die App alles richtig ein.</p>
        </div>
        {text.trim() && (
          <p className="small" role="status">Erkannt: <strong>{draft.title || 'ohne Namen'}</strong> · {nIng} {nIng === 1 ? 'Zutat' : 'Zutaten'} · {nSteps} {nSteps === 1 ? 'Schritt' : 'Schritte'}{draft.servings ? ` · ${draft.servings} Portionen` : ''}</p>
        )}
        <button className="btn btn-primary btn-lg" disabled={!nIng && !nSteps}>Weiter</button>
      </form>
      <button className="btn btn-ghost btn-lg" style={{ marginTop: 8 }} onClick={onManual}>Lieber Feld für Feld eingeben</button>
      <details className="more">
        <summary>Mit Claude anlegen</summary>
        <p className="small muted">Kopiere die Anleitung einmal in einen Claude-Chat. Danach nennst du dort ein Rezept oder schickst ein Foto und bekommst einen Link, der es hier ausgefüllt öffnet. Öffnet der Link nicht die App, füge ihn einfach oben ein.</p>
        <button className="btn btn-secondary" onClick={() => void copyInstructions()}><Copy size={18} aria-hidden /> Anleitung kopieren</button>
      </details>
    </div>
  )
}

function RecipeForm({ ctx, existing, draft, onDone, onBack }: Props & { onBack: () => void }) {
  const toast = useToast()
  const [title, setTitle] = useState(existing?.title ?? draft?.title ?? '')
  const [servings, setServings] = useState(existing?.servings ?? draft?.servings ?? 4)
  const [minutes, setMinutes] = useState(String(existing?.ready_minutes || draft?.minutes || ''))
  const [ingText, setIngText] = useState(() => existing ? existing.ingredients.map(ingredientLine).join('\n') : draft?.ingredientText ?? '')
  const [stepText, setStepText] = useState(existing ? existing.steps.join('\n\n') : draft?.stepText ?? '')
  const [extrasOpen] = useState(!!(existing?.image_path || minutes))
  const [imagePath, setImagePath] = useState<string | null>(existing?.image_path ?? null)
  const [preview, setPreview] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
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
        steps, imagePath: path, sourceUrl: existing?.source_url ?? draft?.sourceUrl ?? null,
      }, existing, id)
      toast('Rezept gespeichert')
      onDone()
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="page">
      <header className="topbar">
        <button className="icon-btn" aria-label="Zurück" onClick={onBack}><ArrowLeft size={24} aria-hidden /></button>
        <h1 style={{ fontSize: 'var(--text-lg)' }}>{existing ? 'Rezept bearbeiten' : draft ? 'Kurz prüfen' : 'Neues Rezept'}</h1>
      </header>

      <form onSubmit={save}>
        <div className="field">
          <label htmlFor="r-title">Name</label>
          <input id="r-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
        </div>

        <div className="field">
          <label htmlFor="r-serv">Portionen</label>
          <input id="r-serv" className="input" type="number" inputMode="numeric" min={1} max={100} value={servings}
            onChange={(e) => setServings(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} />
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

        <details className="more" open={extrasOpen}>
          <summary>Foto und Kochzeit (optional)</summary>
          <div className="field">
            <span className="small" style={{ fontWeight: 600 }}>Foto</span>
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
          <div className="field">
            <label htmlFor="r-min">Minuten</label>
            <input id="r-min" className="input" type="number" inputMode="numeric" min={0} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </div>
        </details>

        {error && <p className="error-text" role="alert">{error}</p>}
        <button className="btn btn-primary btn-lg" disabled={busy}>{busy ? <span className="spinner" aria-hidden /> : null} Speichern</button>
      </form>
    </div>
  )
}
