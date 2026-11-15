// Einheiten: Erkennen, Umrechnen, Formatieren.
// Umgerechnet wird nur innerhalb von Masse (g) und Volumen (ml). Alles andere
// (EL, TL, Stück, Bund, …) bleibt, wie es ist – wie schwer eine Zwiebel ist,
// raten wir nicht.

export type Family = 'mass' | 'volume' | 'other'

interface UnitDef {
  canon: string // Anzeigeform
  family: Family
  factor: number // in Basiseinheit (g bzw. ml); 1 bei 'other'
  aliases: string[]
}

const DEFS: UnitDef[] = [
  { canon: 'g', family: 'mass', factor: 1, aliases: ['g', 'gr', 'gramm', 'grams', 'gram'] },
  { canon: 'kg', family: 'mass', factor: 1000, aliases: ['kg', 'kilo', 'kilogramm'] },
  { canon: 'ml', family: 'volume', factor: 1, aliases: ['ml', 'milliliter'] },
  { canon: 'cl', family: 'volume', factor: 10, aliases: ['cl', 'zentiliter'] },
  { canon: 'dl', family: 'volume', factor: 100, aliases: ['dl', 'deziliter'] },
  { canon: 'l', family: 'volume', factor: 1000, aliases: ['l', 'liter', 'ltr'] },
  { canon: 'EL', family: 'other', factor: 1, aliases: ['el', 'essl', 'essl.', 'esslöffel', 'eßlöffel', 'tbsp', 'tablespoon', 'tablespoons'] },
  { canon: 'TL', family: 'other', factor: 1, aliases: ['tl', 'teel', 'teel.', 'teelöffel', 'tsp', 'teaspoon', 'teaspoons'] },
  { canon: 'Prise', family: 'other', factor: 1, aliases: ['prise', 'prisen', 'pinch'] },
  { canon: 'Msp.', family: 'other', factor: 1, aliases: ['msp', 'msp.', 'messerspitze', 'messerspitzen'] },
  { canon: 'Stück', family: 'other', factor: 1, aliases: ['stück', 'stk', 'stk.', 'st.', 'piece', 'pieces'] },
  { canon: 'Bund', family: 'other', factor: 1, aliases: ['bund', 'bd.', 'bunch'] },
  { canon: 'Dose', family: 'other', factor: 1, aliases: ['dose', 'dosen', 'can', 'cans'] },
  { canon: 'Glas', family: 'other', factor: 1, aliases: ['glas', 'gläser', 'jar'] },
  { canon: 'Pck.', family: 'other', factor: 1, aliases: ['pck', 'pck.', 'pkg', 'pkg.', 'packung', 'packungen', 'päckchen', 'pack', 'package'] },
  { canon: 'Becher', family: 'other', factor: 1, aliases: ['becher'] },
  { canon: 'Zehe', family: 'other', factor: 1, aliases: ['zehe', 'zehen', 'clove', 'cloves'] },
  { canon: 'Scheibe', family: 'other', factor: 1, aliases: ['scheibe', 'scheiben', 'slice', 'slices'] },
  { canon: 'Tasse', family: 'other', factor: 1, aliases: ['tasse', 'tassen'] },
  { canon: 'Handvoll', family: 'other', factor: 1, aliases: ['handvoll', 'hand voll'] },
  { canon: 'Zweig', family: 'other', factor: 1, aliases: ['zweig', 'zweige', 'sprig', 'sprigs'] },
  { canon: 'Blatt', family: 'other', factor: 1, aliases: ['blatt', 'blätter'] },
  { canon: 'Würfel', family: 'other', factor: 1, aliases: ['würfel'] },
  { canon: 'Tüte', family: 'other', factor: 1, aliases: ['tüte', 'tüten', 'beutel'] },
  { canon: 'Flasche', family: 'other', factor: 1, aliases: ['flasche', 'flaschen'] },
  { canon: 'Kopf', family: 'other', factor: 1, aliases: ['kopf', 'köpfe'] },
  { canon: 'Knolle', family: 'other', factor: 1, aliases: ['knolle', 'knollen'] },
  { canon: 'Stange', family: 'other', factor: 1, aliases: ['stange', 'stangen'] },
  { canon: 'Schuss', family: 'other', factor: 1, aliases: ['schuss', 'spritzer'] },
]

const BY_ALIAS = new Map<string, UnitDef>()
const BY_CANON = new Map<string, UnitDef>()
for (const d of DEFS) {
  BY_CANON.set(d.canon, d)
  for (const a of d.aliases) BY_ALIAS.set(a, d)
}

/** Erkennt eine Einheit (Groß-/Kleinschreibung egal). Liefert die Anzeigeform oder null. */
export function parseUnit(word: string): string | null {
  const w = word.trim().toLowerCase()
  return BY_ALIAS.get(w)?.canon ?? BY_ALIAS.get(w.replace(/\.$/, ''))?.canon ?? null
}

export function unitFamily(unit: string | null): Family {
  if (!unit) return 'other'
  return BY_CANON.get(unit)?.family ?? 'other'
}

/** Schlüssel, unter dem Mengen addiert werden dürfen. */
export function sumKey(unit: string | null): string {
  const fam = unitFamily(unit)
  if (fam === 'mass') return '#g'
  if (fam === 'volume') return '#ml'
  return unit ?? ''
}

/** In Basiseinheit umrechnen (g/ml); andere Einheiten bleiben. */
export function toBase(amount: number, unit: string | null): number {
  if (!unit) return amount
  return amount * (BY_CANON.get(unit)?.factor ?? 1)
}

/** Basiseinheit lesbar machen: 1500 g → 1,5 kg, 250 ml → 250 ml. */
export function fromBase(amount: number, key: string): { amount: number; unit: string | null } {
  if (key === '#g') return amount >= 1000 ? { amount: amount / 1000, unit: 'kg' } : { amount, unit: 'g' }
  if (key === '#ml') return amount >= 1000 ? { amount: amount / 1000, unit: 'l' } : { amount, unit: 'ml' }
  return { amount, unit: key || null }
}

const FRACTIONS: [number, string][] = [
  [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'],
]

/** Deutsche Zahl: 1,5 · ½ · 2 ¼. Gramm/ml ganzzahlig gerundet. */
export function formatAmount(amount: number, unit: string | null = null): string {
  const fam = unitFamily(unit)
  if ((unit === 'g' || unit === 'ml') && amount >= 10) {
    return String(Math.round(amount / 5) * 5 || Math.round(amount))
  }
  if (fam === 'other' || unit === null) {
    const whole = Math.floor(amount + 1e-9)
    const rest = amount - whole
    if (rest < 0.01) return String(whole)
    for (const [v, s] of FRACTIONS) {
      if (Math.abs(rest - v) < 0.03) return whole ? `${whole} ${s}` : s
    }
  }
  const rounded = Math.round(amount * 100) / 100
  return rounded.toLocaleString('de-DE', { maximumFractionDigits: 2 })
}

const PLURAL: Record<string, string> = {
  Zehe: 'Zehen', Dose: 'Dosen', Scheibe: 'Scheiben', Tasse: 'Tassen', Prise: 'Prisen', Zweig: 'Zweige',
  Tüte: 'Tüten', Flasche: 'Flaschen', Knolle: 'Knollen', Stange: 'Stangen', Glas: 'Gläser', Kopf: 'Köpfe', Blatt: 'Blätter',
}

/** Anzeige: „2 Zehen“ statt „2 Zehe“. Gespeichert bleibt immer die Grundform. */
export function unitLabel(amount: number | null, unit: string | null): string | null {
  if (!unit) return unit
  return amount != null && amount > 1 && PLURAL[unit] ? PLURAL[unit] : unit
}

export function formatQuantity(amount: number | null, unit: string | null): string {
  if (amount == null) return unit ?? ''
  const a = formatAmount(amount, unit)
  return unit ? `${a} ${unitLabel(amount, unit)}` : a
}
