/** Element von `from` nach `to` verschieben, neue Liste zurück. */
export function reorder<T>(list: T[], from: number, to: number): T[] {
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

/** Zielposition beim Ziehen: um wie viele Zeilen wurde verschoben? */
export function dragTarget(from: number, dy: number, rowHeight: number, count: number): number {
  if (rowHeight <= 0) return from
  return Math.max(0, Math.min(count - 1, from + Math.round(dy / rowHeight)))
}
