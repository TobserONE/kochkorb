import { describe, expect, it } from 'vitest'
import { basicStatus, cleanSynonyms } from './basics'

const basics = [
  { id: 'salz', name: 'Salz', synonyms: ['Meersalz'] },
  { id: 'oel', name: 'Öl', synonyms: ['Olivenöl'] },
  { id: 'alt', name: 'Zimt', synonyms: [], deleted: true },
]
const e = (id: string, name: string, basic_id: string | null, extra = {}) => ({ id, name, basic_id, checked_at: null, deleted: false, ...extra })

describe('basicStatus', () => {
  it('per basic_id und per Name', () => {
    const s = basicStatus(basics, [e('1', 'Salz', 'salz'), e('2', 'Olivenöl', null), e('3', 'Tomaten', null)])
    expect([...s.keys()].sort()).toEqual(['oel', 'salz'])
  })
  it('abgehakt oder gelöscht = wieder da', () => {
    const s = basicStatus(basics, [e('1', 'Salz', 'salz', { checked_at: 'x' }), e('2', 'Öl', 'oel', { deleted: true })])
    expect(s.size).toBe(0)
  })
  it('gelöschtes Basic zählt nicht', () => {
    expect(basicStatus(basics, [e('1', 'Zimt', 'alt')]).size).toBe(0)
  })
})

describe('cleanSynonyms', () => {
  it('trimmt, entfernt Doppelte und den Namen selbst', () => {
    expect(cleanSynonyms('Salz', [' Meersalz ', 'meersalz', 'Salz', '', 'Jod  salz'])).toEqual(['Meersalz', 'Jod salz'])
  })
})
