// Edge Function "recipes": Rezeptsuche und -details über Spoonacular, übersetzt mit DeepL.
// Keys nur als Supabase-Secrets: SPOONACULAR_API_KEY, DEEPL_API_KEY.
// Aufruf nur mit gültigem Login (JWT-Prüfung beim Deploy aktiv) und nur für Mitglieder eines Haushalts.
//
// Spoonacular-Bedingungen (spoonacular.com/food-api/terms):
//  - Rezeptdaten höchstens 1 Stunde zwischenspeichern; dauerhaft nur ID, Titel, Bild-URL.
//  - Backlink auf spoonacular.com/food-api und Originalquelle nennen (macht die App).
// Deshalb: recipe_cache 1 h. Dauerhaft übersetzt gespeichert werden nur Suchbegriffe (unsere eigenen
// Eingaben), Titel und einzelne Zutatennamen (allgemeiner Wortschatz) – keine Zubereitungstexte.
//
// POST { action: "search", q: "Nudelauflauf", offset?: 0 }
//   → { results: [{ id, title, image }], total, translatedQuery }
// POST { action: "detail", id: 12345 }
//   → { recipe: { external_id, title, image_url, servings, ready_minutes, ingredients[], steps[], source_url, attribution } }
//
// Kontingent: Spoonacular meldet den Verbrauch im Header X-API-Quota-Used;
// bei 402 (Tageslimit) antworten wir mit { error: "limit" }.

import { createClient } from 'npm:@supabase/supabase-js@2'

const SPOON = 'https://api.spoonacular.com'
const DEEPL_FREE = 'https://api-free.deepl.com/v2/translate'
const DEEPL_PRO = 'https://api.deepl.com/v2/translate'
const CACHE_MS = 60 * 60 * 1000 // 1 Stunde, siehe oben

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  db: { schema: 'einkauf' },
  auth: { persistSession: false },
})

class LimitError extends Error {}

// ------------------------------------------------------------------ Übersetzung
// ------------------------------------------------------------------ Fahrenheit → Celsius
// Kopie von src/lib/temperature.ts (dort getestet) – vor der Übersetzung anwenden.

const NUM = String.raw`(\d{2,3})`
const RANGE = String.raw`(?:\s*(?:-|–|to|bis|or|oder)\s*` + NUM + ')?'
const DEG = String.raw`(?:°|º|degrees?|grad)`
// „350°F“, „350 degrees F“, „350F“, „350–375 °F“, „350 Grad Fahrenheit“
const EXPLICIT = new RegExp(NUM + RANGE + String.raw`\s*(?:` + DEG + String.raw`\s*)?(?:F\b|Fahrenheit\b)`, 'gi')
// „425 Grad“ / „425 degrees“ ohne Einheit: ab 250 ist das bei US-Rezepten Fahrenheit
const BARE = new RegExp(NUM + RANGE + String.raw`\s*` + DEG + String.raw`(?!\s*(?:C\b|Celsius|F\b|Fahrenheit))`, 'gi')

function toCelsius(f: number): number {
  const c = ((f - 32) * 5) / 9
  return f >= 250 ? Math.round(c / 10) * 10 : Math.round(c)
}

const fmt = (a: string, b: string | undefined) =>
  b ? `${toCelsius(+a)}–${toCelsius(+b)} °C` : `${toCelsius(+a)} °C`

function fahrenheitToCelsius(text: string): string {
  return text
    .replace(EXPLICIT, (_m, a: string, b?: string) => fmt(a, b))
    .replace(BARE, (m, a: string, b?: string) => (+a >= 250 ? fmt(a, b) : m))
}


async function sha(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Übersetzt Texte. direction "de" = EN→DE, "en" = DE→EN. `keep` = Ergebnis dauerhaft cachen. */
async function translate(texts: string[], direction: 'de' | 'en', keep = true): Promise<string[]> {
  const key = Deno.env.get('DEEPL_API_KEY')
  const out = [...texts]
  const todo: { i: number; text: string; hash: string }[] = []
  const hashes = await Promise.all(texts.map((t) => sha(`${direction}:${t}`)))
  const nonEmpty = hashes.filter((_, i) => texts[i].trim())
  if (nonEmpty.length) {
    const { data } = await db.from('translations').select('hash, text_de').in('hash', nonEmpty)
    const hit = new Map((data ?? []).map((r) => [r.hash, r.text_de]))
    texts.forEach((t, i) => {
      if (!t.trim()) return
      const h = hit.get(hashes[i])
      if (h !== undefined) out[i] = h
      else todo.push({ i, text: t, hash: hashes[i] })
    })
  }
  if (!todo.length || !key) return out // ohne Key: Originaltext

  const url = key.endsWith(':fx') ? DEEPL_FREE : DEEPL_PRO
  for (let s = 0; s < todo.length; s += 50) {
    const chunk = todo.slice(s, s + 50)
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `DeepL-Auth-Key ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: chunk.map((c) => c.text),
        source_lang: direction === 'de' ? 'EN' : 'DE',
        target_lang: direction === 'de' ? 'DE' : 'EN-US',
        ...(direction === 'de' ? { formality: 'prefer_less' } : {}),
      }),
    })
    if (!res.ok) {
      console.error('DeepL', res.status, await res.text())
      return out // Übersetzung fehlgeschlagen → Original anzeigen statt Fehler
    }
    const body = await res.json() as { translations: { text: string }[] }
    const rows = chunk.map((c, k) => ({ hash: c.hash, text_de: body.translations[k].text }))
    chunk.forEach((c, k) => { out[c.i] = body.translations[k].text })
    if (keep) await db.from('translations').upsert(rows)
    await addUsage(0, chunk.reduce((n, c) => n + c.text.length, 0))
  }
  return out
}

// ------------------------------------------------------------------ Spoonacular
async function addUsage(points: number, chars: number) {
  const day = new Date().toISOString().slice(0, 10)
  const { data } = await db.from('api_usage').select('points, deepl_chars').eq('day', day).maybeSingle()
  await db.from('api_usage').upsert({
    day,
    points: points || Number(data?.points ?? 0),
    deepl_chars: Number(data?.deepl_chars ?? 0) + chars,
  })
}

async function spoon(path: string, params: Record<string, string>) {
  const key = Deno.env.get('SPOONACULAR_API_KEY')
  if (!key) throw new Error('SPOONACULAR_API_KEY fehlt')
  const url = new URL(SPOON + path)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  url.searchParams.set('apiKey', key)
  const res = await fetch(url)
  const used = Number(res.headers.get('x-api-quota-used') ?? 0)
  if (used) await addUsage(used, 0)
  if (res.status === 402) throw new LimitError()
  if (!res.ok) throw new Error(`Spoonacular ${res.status}`)
  return res.json()
}

// ------------------------------------------------------------------ Aktionen
async function search(q: string, offset: number) {
  const query = q.trim().slice(0, 100)
  const [en] = query ? await translate([query], 'en') : ['']
  const data = await spoon('/recipes/complexSearch', {
    query: en,
    number: '20',
    offset: String(Math.max(0, Math.min(offset, 900))),
    instructionsRequired: 'true',
    sort: query ? 'meta-score' : 'popularity',
  }) as { results: { id: number; title: string; image?: string }[]; totalResults: number }
  const titles = await translate(data.results.map((r) => r.title), 'de')
  return {
    translatedQuery: en,
    total: data.totalResults,
    results: data.results.map((r, i) => ({ id: r.id, title: titles[i], image: r.image ?? null })),
  }
}

interface SpoonIngredient {
  name: string
  nameClean?: string | null
  original: string
  amount: number
  unit: string
  measures?: { metric?: { amount: number; unitShort: string } }
}

async function detail(id: number) {
  const key = String(id)
  const { data: cached } = await db.from('recipe_cache').select('data_de, fetched_at').eq('external_id', key).maybeSingle()
  if (cached && Date.now() - new Date(cached.fetched_at).getTime() < CACHE_MS) {
    return { recipe: cached.data_de, cached: true }
  }

  const r = await spoon(`/recipes/${id}/information`, { includeNutrition: 'false' }) as {
    id: number; title: string; image?: string; servings: number; readyInMinutes?: number
    sourceUrl?: string; sourceName?: string; creditsText?: string
    extendedIngredients: SpoonIngredient[]
    analyzedInstructions?: { steps: { step: string }[] }[]
    instructions?: string
  }

  let steps = (r.analyzedInstructions ?? []).flatMap((a) => a.steps.map((s) => s.step.trim())).filter(Boolean)
  if (!steps.length && r.instructions) {
    steps = r.instructions.replace(/<[^>]+>/g, '\n').split(/\n+/).map((s) => s.trim()).filter(Boolean)
  }

  steps = steps.map(fahrenheitToCelsius)
  const ings = r.extendedIngredients ?? []
  const names = ings.map((i) => (i.nameClean || i.name || '').trim().replace(/^(pkts?|pkgs?|packages?|packets?|cans?|jars?|box(es)?)\.?\s+/i, ''))
  // Titel + Zutatennamen dürfen in den Dauer-Cache, Zubereitungstexte nicht
  const [short, stepsDe] = await Promise.all([
    translate([r.title, ...names], 'de'),
    translate(steps, 'de', false),
  ])
  const titleDe = short[0]
  const namesDe = short.slice(1)

  const recipe = {
    external_id: key,
    title: titleDe,
    image_url: r.image ?? null,
    servings: r.servings || 2,
    ready_minutes: r.readyInMinutes ?? null,
    // Einheiten roh (metrisch); die App normalisiert sie (lib/units)
    ingredients: ings.map((i, k) => ({
      amount: i.measures?.metric?.amount ?? i.amount ?? null,
      unit_raw: i.measures?.metric?.unitShort ?? i.unit ?? '',
      name: namesDe[k] || names[k],
      original: i.original,
    })),
    steps: stepsDe,
    source_url: r.sourceUrl ?? null,
    attribution: r.sourceName || r.creditsText || null,
  }
  await db.from('recipe_cache').upsert({ external_id: key, data_de: recipe, fetched_at: new Date().toISOString() })
  // Aufräumen: nichts länger als 1 Stunde aufheben
  await db.from('recipe_cache').delete().lt('fetched_at', new Date(Date.now() - CACHE_MS).toISOString())
  return { recipe, cached: false }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  try {
    // Nur wer in einem Haushalt ist, darf suchen – sonst könnte jeder mit Konto das Tageslimit verbrauchen
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: auth } = await db.auth.getUser(token)
    if (!auth?.user) return json({ error: 'auth' }, 401)
    const { count } = await db.from('members').select('user_id', { count: 'exact', head: true }).eq('user_id', auth.user.id)
    if (!count) return json({ error: 'kein Haushalt' }, 403)

    const body = await req.json().catch(() => ({}))
    if (body.action === 'search') return json(await search(String(body.q ?? ''), Number(body.offset ?? 0)))
    if (body.action === 'detail') {
      const id = Number(body.id)
      if (!Number.isInteger(id) || id <= 0) return json({ error: 'id' }, 400)
      return json(await detail(id))
    }
    return json({ error: 'action' }, 400)
  } catch (e) {
    if (e instanceof LimitError) return json({ error: 'limit' }, 429)
    console.error(e)
    return json({ error: e instanceof Error ? e.message : 'unbekannt' }, 500)
  }
})
