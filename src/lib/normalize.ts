// name_key: der Vergleichsschlüssel für "gleiche Zutat".
// Klein, ohne Zusatzzeichen, letztes Wort grob in die Einzahl gebracht.
// "Rote Zwiebeln" → "rote zwiebel" (bleibt getrennt von "zwiebel").

const IRREGULAR: Record<string, string> = {
  äpfel: 'apfel',
  eier: 'ei',
  nüsse: 'nuss',
  walnüsse: 'walnuss',
  haselnüsse: 'haselnuss',
  erdnüsse: 'erdnuss',
  kräuter: 'kraut',
  blätter: 'blatt',
  hähnchenbrustfilets: 'hähnchenbrustfilet',
  champignons: 'champignon',
  shrimps: 'shrimp',
  chilis: 'chili',
  paprikas: 'paprika',
  avocados: 'avocado',
  mangos: 'mango',
  kiwis: 'kiwi',
  zucchinis: 'zucchini',
  brötchen: 'brötchen',
  würstchen: 'würstchen',
  filets: 'filet',
  steaks: 'steak',
  joghurts: 'joghurt',
  baguettes: 'baguette',
  tortillas: 'tortilla',
  wraps: 'wrap',
}

function singular(word: string): string {
  if (IRREGULAR[word]) return IRREGULAR[word]
  if (word.length <= 4) return word
  // Zwiebeln → zwiebel, Kartoffeln → kartoffel, Möhren → möhre, Tomaten → tomate.
  // Wörter, die schon in der Einzahl auf -en enden (Schinken, Hähnchen), werden
  // ebenfalls gekürzt – Ein- und Mehrzahl sind dort gleich, der Schlüssel also auch.
  if (/(el|er)n$/.test(word)) return word.slice(0, -1)
  if (/en$/.test(word)) return word.slice(0, -1)
  return word
}

export function nameKey(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ') // "Zwiebel(n)", "(optional)"
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean) return ''
  const words = clean.split(' ')
  words[words.length - 1] = singular(words[words.length - 1])
  return words.join(' ')
}

/** Erster Buchstabe groß – für Einträge, die jemand klein getippt hat. */
export function displayName(name: string): string {
  const t = name.trim().replace(/\s+/g, ' ')
  return t ? t[0].toLocaleUpperCase('de-DE') + t.slice(1) : t
}
