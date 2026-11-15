// Vorrat (S11): „auf der Liste“ wird abgeleitet, nie gespeichert.
// Ein Basic gilt als leer, solange ein offener Listeneintrag dazu existiert –
// per basic_id oder per Name/Synonym (jemand hat „Salz“ von Hand eingetippt).
// Abhaken im Laden = Eintrag nicht mehr offen = Basic wieder da.

import { nameKey } from './normalize'
import { matchBasic, type BasicLike } from './toList'

export interface BasicEntryLike { id: string; name: string; basic_id: string | null; checked_at: string | null; deleted: boolean }

export function basicStatus<E extends BasicEntryLike>(basics: BasicLike[], entries: E[]): Map<string, E[]> {
  const live = basics.filter((b) => !b.deleted)
  const ids = new Set(live.map((b) => b.id))
  const out = new Map<string, E[]>()
  for (const e of entries) {
    if (e.deleted || e.checked_at) continue
    const id = e.basic_id && ids.has(e.basic_id) ? e.basic_id : matchBasic(e.name, live)?.id
    if (!id) continue
    const l = out.get(id)
    if (l) l.push(e)
    else out.set(id, [e])
  }
  return out
}

/** Synonyme aufräumen: trimmen, Duplikate (auch zum Namen) raus. */
export function cleanSynonyms(name: string, synonyms: string[]): string[] {
  const seen = new Set([nameKey(name)])
  const out: string[] = []
  for (const s of synonyms) {
    const t = s.trim().replace(/\s+/g, ' ')
    const k = nameKey(t)
    if (!k || seen.has(k)) continue
    seen.add(k)
    out.push(t)
  }
  return out
}
