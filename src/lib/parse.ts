// Mengen-Erkennung für Schnelleingabe und Text-Import.
// "500 g Hack" · "½ TL Salz" · "2-3 Zehen Knoblauch" · "200g Mehl"
// "Zwiebel(n), gewürfelt" · "1 Dose Tomaten (400 g)" · "etwas Salz" · "Mehl 200 g"

import { parseUnit } from './units'
import { displayName } from './normalize'

export interface ParsedLine {
  amount: number | null
  unit: string | null
  name: string
  note: string | null
}

const UNICODE_FRACTIONS: Record<string, number> = {
  '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅕': 0.2,
}

const WORD_NUMBERS: Record<string, number> = {
  ein: 1, eine: 1, einen: 1, einem: 1, einer: 1, zwei: 2, drei: 3, vier: 4, fünf: 5,
  sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwölf: 12, halbe: 0.5, halber: 0.5, halbes: 0.5,
}

// Zahl am Anfang: "1,5" "1.5" "1/2" "1 1/2" "½" "1½" "2-3" "2 – 3"
// Reihenfolge wichtig: Brüche vor einfachen Zahlen, sonst gewinnt "1" aus "1/2".
const NUM = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?(?:\s*[½¼¾⅓⅔⅛⅕])?|[½¼¾⅓⅔⅛⅕])`
const LEAD = new RegExp(String.raw`^(${NUM})(?:\s*[-–—]\s*(${NUM}))?\s*`)
// Zahl am Ende: "Mehl 200 g" (z. B. aus Tabellen)
const TRAIL = new RegExp(String.raw`^(.*\D)\s+(${NUM})\s*([\p{L}.]+)?$`, 'u')

export function parseNumber(raw: string): number | null {
  const s = raw.trim().replace(',', '.')
  let m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/)
  if (m) return +m[1] + +m[2] / +m[3]
  m = s.match(/^(\d+)\/(\d+)$/)
  if (m) return +m[2] ? +m[1] / +m[2] : null
  m = s.match(/^(\d+(?:\.\d+)?)\s*([½¼¾⅓⅔⅛⅕])$/)
  if (m) return +m[1] + UNICODE_FRACTIONS[m[2]]
  if (UNICODE_FRACTIONS[s] !== undefined) return UNICODE_FRACTIONS[s]
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

function splitNote(rest: string): { name: string; note: string | null } {
  let name = rest
  const notes: string[] = []
  // Klammern: "(400 g)", "(n)", "(optional)"
  name = name.replace(/\(([^)]*)\)/g, (_, inner: string) => {
    const t = inner.trim()
    if (t && !/^(n|s|e|en|er)$/i.test(t)) notes.push(t)
    return ' '
  })
  // Komma: "Zwiebel, gewürfelt"
  const comma = name.indexOf(',')
  if (comma > 0) {
    notes.push(name.slice(comma + 1).trim())
    name = name.slice(0, comma)
  }
  name = name.replace(/\s+/g, ' ').trim()
  const note = notes.filter(Boolean).join(', ')
  return { name, note: note || null }
}

export function parseLine(input: string): ParsedLine {
  let s = input
    .replace(/\t+/g, ' ')
    .replace(/^[\s•·*\-–—▪◦]+/, '') // Aufzählungszeichen
    .replace(/\s+/g, ' ')
    .trim()
  if (!s) return { amount: null, unit: null, name: '', note: null }

  let amount: number | null = null
  let unit: string | null = null

  // "200g" → "200 g"
  s = s.replace(/^(\d+(?:[.,]\d+)?)([a-zA-ZäöüÄÖÜ]+\.?)(?=\s|$)/, '$1 $2')

  const lead = s.match(LEAD)
  if (lead && lead[0].length > 0) {
    const a = parseNumber(lead[1])
    const b = lead[2] ? parseNumber(lead[2]) : null
    // Bei Spannen ("2-3") lieber etwas mehr einkaufen.
    amount = b ?? a
    s = s.slice(lead[0].length)
  } else {
    const first = s.split(' ')[0].toLowerCase()
    if (WORD_NUMBERS[first] !== undefined && s.includes(' ')) {
      amount = WORD_NUMBERS[first]
      s = s.slice(first.length).trim()
    }
  }

  if (amount !== null) {
    const words = s.split(' ')
    // zwei Wörter ("hand voll") oder eins
    const two = words.length > 2 ? parseUnit(`${words[0]} ${words[1]}`) : null
    if (two) {
      unit = two
      s = words.slice(2).join(' ')
    } else if (words.length > 1 || parseUnit(words[0])) {
      const u = parseUnit(words[0])
      if (u && words.length > 1) {
        unit = u
        s = words.slice(1).join(' ')
      }
    }
  } else {
    // "Mehl 200 g"
    const t = s.match(TRAIL)
    if (t) {
      const u = t[3] ? parseUnit(t[3]) : null
      if (!t[3] || u) {
        amount = parseNumber(t[2])
        unit = u
        s = t[1].trim()
      }
    }
  }

  // "etwas Salz", "evtl. Petersilie", "n. B. Pfeffer"
  let leadingNote: string | null = null
  const fuzzy = s.match(/^(etwas|einige|ein paar|evtl\.?|eventuell|optional|n\.\s?b\.?|nach belieben|reichlich|wenig)\s+/i)
  if (fuzzy && s.length > fuzzy[0].length) {
    leadingNote = fuzzy[1].toLowerCase()
    s = s.slice(fuzzy[0].length)
  }
  // "von der", "vom" am Anfang nach Einheit ("1 Prise vom Salz") – selten, aber harmlos
  s = s.replace(/^(vom|von der|von)\s+/i, '')

  const { name, note } = splitNote(s)
  const notes = [leadingNote, note].filter(Boolean).join(', ')
  if (amount !== null && (!Number.isFinite(amount) || amount <= 0)) amount = null
  return { amount, unit, name: displayName(name), note: notes || null }
}

/**
 * Mehrzeiliger Text-Import. Zeilen, die nur aus Menge+Einheit bestehen
 * (typisch beim Kopieren aus Tabellen: "200 g" ⏎ "Mehl"), werden mit der
 * nächsten Zeile verbunden. Überschriften ("Für den Teig:") werden übersprungen.
 */
export function parseIngredientBlock(text: string): ParsedLine[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const out: ParsedLine[] = []
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]
    if (/^(zutaten|für\b.*|zubereitung)\s*:?\s*$/i.test(line) || /:\s*$/.test(line)) continue
    const onlyQty = parseLine(line)
    const isQtyOnly =
      onlyQty.amount !== null &&
      (onlyQty.name === '' || (onlyQty.unit === null && parseUnit(onlyQty.name) !== null))
    if (isQtyOnly && i + 1 < lines.length) {
      line = `${line} ${lines[++i]}`
    }
    const p = parseLine(line)
    if (p.name) out.push(p)
  }
  return out
}
