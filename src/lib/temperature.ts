// Fahrenheit → Celsius in Rezepttexten (Spoonacular-Rezepte sind meist amerikanisch).
// Gleiche Logik steckt in supabase/functions/recipes/index.ts – dort vor der Übersetzung,
// hier für schon gespeicherte Favoriten und übersetzte Texte („425 Grad“).

const NUM = String.raw`(\d{2,3})`
const RANGE = String.raw`(?:\s*(?:-|–|to|bis|or|oder)\s*` + NUM + ')?'
const DEG = String.raw`(?:°|º|degrees?|grad)`
// „350°F“, „350 degrees F“, „350F“, „350–375 °F“, „350 Grad Fahrenheit“
const EXPLICIT = new RegExp(NUM + RANGE + String.raw`\s*(?:` + DEG + String.raw`\s*)?(?:F\b|Fahrenheit\b)`, 'gi')
// „425 Grad“ / „425 degrees“ ohne Einheit: ab 250 ist das bei US-Rezepten Fahrenheit
const BARE = new RegExp(NUM + RANGE + String.raw`\s*` + DEG + String.raw`(?!\s*(?:C\b|Celsius|F\b|Fahrenheit))`, 'gi')

export function toCelsius(f: number): number {
  const c = ((f - 32) * 5) / 9
  return f >= 250 ? Math.round(c / 10) * 10 : Math.round(c)
}

const fmt = (a: string, b: string | undefined) =>
  b ? `${toCelsius(+a)}–${toCelsius(+b)} °C` : `${toCelsius(+a)} °C`

export function fahrenheitToCelsius(text: string): string {
  return text
    .replace(EXPLICIT, (_m, a: string, b?: string) => fmt(a, b))
    .replace(BARE, (m, a: string, b?: string) => (+a >= 250 ? fmt(a, b) : m))
}
