import { describe, expect, it } from 'vitest'
import { dragTarget, reorder } from './reorder'

describe('reorder', () => {
  it('nach unten und oben', () => {
    expect(reorder(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(reorder(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c'])
  })
  it('Ziel aus Zugweite, begrenzt auf die Liste', () => {
    expect(dragTarget(1, 70, 56, 5)).toBe(2)
    expect(dragTarget(1, 20, 56, 5)).toBe(1)
    expect(dragTarget(1, -500, 56, 5)).toBe(0)
    expect(dragTarget(1, 900, 56, 5)).toBe(4)
  })
})
