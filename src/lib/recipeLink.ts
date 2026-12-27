// Rezept-Link: "#/rezept?name=…&portionen=4&minuten=30&zutaten=250 g Mehl|3 Eier&schritte=…|…&quelle=https://…"
// Bewusst lesbar statt Base64, damit Claude ihn in jedem Chat ohne Werkzeuge schreiben kann.
import { ingredientLine, importRecipeText } from './recipe'

/** Vorausgefülltes, noch nicht gespeichertes Rezept. */
export interface RecipeDraft {
  key: string
  title: string
  servings: number | null
  minutes: number | null
  ingredientText: string // eine Zutat pro Zeile
  stepText: string // Schritte durch Leerzeile getrennt
  sourceUrl: string | null
}

const MAX_LENGTH = 30_000
const LINK = /#\/rezept\?(\S+)/

const parts = (v: string | null) => (v ?? '').split(/\||\r?\n/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)
const int = (v: string | null, min: number, max: number) => {
  const n = Math.round(Number(v))
  return v && Number.isFinite(n) && n >= min && n <= max ? n : null
}

/** Findet einen Rezept-Link in einem Text (Adresszeile oder Eingabefeld). */
export function parseRecipeLink(text: string): RecipeDraft | null {
  const m = text.length <= MAX_LENGTH ? text.match(LINK) : null
  if (!m) return null
  const q = new URLSearchParams(m[1])
  const ingredients = parts(q.get('zutaten'))
  const steps = parts(q.get('schritte'))
  if (!ingredients.length && !steps.length) return null
  const source = q.get('quelle')
  return {
    key: crypto.randomUUID(),
    title: (q.get('name') ?? '').replace(/\s+/g, ' ').trim().slice(0, 200),
    servings: int(q.get('portionen'), 1, 100),
    minutes: int(q.get('minuten'), 1, 10_000),
    ingredientText: ingredients.join('\n'),
    stepText: steps.join('\n\n'),
    sourceUrl: source && /^https?:\/\//i.test(source) ? source : null,
  }
}

/** Eingefügter Text oder Link → Entwurf fürs Formular. */
export function draftFromText(text: string): RecipeDraft {
  const link = parseRecipeLink(text)
  if (link) return link
  const r = importRecipeText(text)
  return {
    key: crypto.randomUUID(), title: r.title ?? '', servings: r.servings, minutes: null,
    ingredientText: r.ingredients.map(ingredientLine).join('\n'), stepText: r.steps.join('\n\n'), sourceUrl: null,
  }
}

/** Anleitung zum Kopieren in einen Claude-Chat oder in die Anweisungen eines Claude-Projekts. */
export function claudeInstructions(appUrl: string) {
  return `Du hilfst mir, Rezepte in meine App „Kochkorb“ zu übernehmen. Ich nenne dir ein Rezept, schicke ein Foto oder nur eine Idee. Antworte mit einer kurzen Übersicht des Rezepts und darunter einem anklickbaren Link in genau diesem Format:

${appUrl}#/rezept?name=NAME&portionen=ZAHL&minuten=ZAHL&zutaten=ZUTAT%7CZUTAT&schritte=SCHRITT%7CSCHRITT

Regeln:
- Alle Werte URL-kodieren (Leerzeichen %20, ä %C3%A4, ö %C3%B6, ü %C3%BC, ß %C3%9F, & %26, + %2B, # %23, % %25, Klammern %28 und %29).
- Zutaten und Schritte jeweils mit %7C trennen.
- Zutat als „Menge Einheit Name, Hinweis“, z. B. „250 g Mehl“, „2 Zehen Knoblauch, gehackt“, „Salz“. Metrische Einheiten, sonst EL, TL, Prise, Dose, Bund.
- Schritte kurz und ohne Nummern. minuten weglassen, wenn unbekannt. Bei einem Rezept aus dem Internet zusätzlich &quelle=ADRESSE.
- Bei Fotos nur übernehmen, was lesbar ist, und bei Unklarem nachfragen.

Beispiel:
${appUrl}#/rezept?name=Pfannkuchen&portionen=4&minuten=30&zutaten=250%20g%20Mehl%7C3%20Eier%7C500%20ml%20Milch%7C1%20Prise%20Salz&schritte=Alles%20verr%C3%BChren.%7C10%20Minuten%20ruhen%20lassen.%7CGoldbraun%20backen.`
}
