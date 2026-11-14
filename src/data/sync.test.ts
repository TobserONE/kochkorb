import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { KochkorbDB } from './db'
import { SyncEngine, type Remote } from './sync'
import type { SyncTable } from './types'

// Nachbildung des Servers: srv vergibt der Server, ältere client_ts verlieren
// (wie der Trigger einkauf.sync_stamp), Upsert über id bzw. (household, name_key).
function fakeServer() {
  const tables = new Map<SyncTable, Map<string, any>>()
  let srv = 0
  const subs = new Set<() => void>()
  const key = (t: SyncTable, r: any) => (t === 'category_memory' ? `${r.household_id}|${r.name_key}` : r.id)
  const remote: Remote = {
    async upsert(t, rows) {
      if (!tables.has(t)) tables.set(t, new Map())
      const m = tables.get(t)!
      for (const r of rows) {
        const k = key(t, r)
        const old = m.get(k)
        if (old && r.client_ts < old.client_ts) continue
        m.set(k, { ...old, ...r, id: old?.id ?? r.id ?? `srv-${k}`, srv: ++srv })
      }
      queueMicrotask(() => subs.forEach((s) => s()))
    },
    async pull(t, h, after) {
      return [...(tables.get(t)?.values() ?? [])]
        .filter((r) => r.household_id === h && r.srv > after)
        .sort((a, b) => a.srv - b.srv)
    },
    subscribe(_h, fn) {
      subs.add(fn)
      return () => subs.delete(fn)
    },
  }
  return { remote, tables }
}

let dbn = 0
function device(remote: Remote, online = { v: true }) {
  const db = new KochkorbDB(`test-${++dbn}`)
  const engine = new SyncEngine(remote, db, () => online.v)
  return { db, engine, online }
}

function entry(id: string, p: Record<string, unknown> = {}) {
  return {
    id, household_id: 'h1', name: 'Milch', name_key: 'milch', amount: null, unit: null,
    category_id: null, recipe_id: null, recipe_title: null, basic_id: null, checked_at: null,
    checked_by: null, created_by: null, client_ts: 0, srv: 0, deleted: false,
    created_at: new Date().toISOString(), ...p,
  }
}

describe('SyncEngine', () => {
  it('überträgt einen Eintrag von Handy A nach Handy B', async () => {
    const { remote } = fakeServer()
    const a = device(remote)
    const b = device(remote)
    await a.engine.start('h1')
    await b.engine.start('h1')
    await a.engine.write('list_entries', [entry('x1')])
    await a.engine.sync()
    await b.engine.sync()
    expect((await b.db.list_entries.get('x1'))?.name).toBe('Milch')
    expect(a.engine.status.pending).toBe(0)
  })

  it('offline: Änderungen warten und gehen später raus', async () => {
    const { remote, tables } = fakeServer()
    const a = device(remote, { v: false })
    await a.engine.start('h1')
    await a.engine.write('list_entries', [entry('x1')])
    await a.engine.sync()
    expect(a.engine.status.state).toBe('offline')
    expect(a.engine.status.pending).toBe(1)
    expect(tables.get('list_entries')).toBeUndefined()
    a.online.v = true
    await a.engine.sync()
    expect(tables.get('list_entries')?.get('x1')).toBeTruthy()
    expect(a.engine.status.pending).toBe(0)
  })

  it('Konflikt: die spätere Änderung gewinnt, auch wenn sie früher ankommt', async () => {
    const { remote } = fakeServer()
    const a = device(remote)
    const b = device(remote)
    await a.engine.start('h1')
    await b.engine.start('h1')
    await a.engine.write('list_entries', [entry('x1')])
    await a.engine.sync()
    await b.engine.sync()

    // beide offline, A ändert zuerst, B später
    a.online.v = false
    b.online.v = false
    await a.engine.write('list_entries', [entry('x1', { name: 'Milch A' })])
    await new Promise((r) => setTimeout(r, 5))
    await b.engine.write('list_entries', [entry('x1', { name: 'Milch B' })])

    // B kommt zuerst online, dann A (mit der älteren Änderung)
    b.online.v = true
    await b.engine.sync()
    a.online.v = true
    await a.engine.sync()
    await b.engine.sync()

    expect((await a.db.list_entries.get('x1'))?.name).toBe('Milch B')
    expect((await b.db.list_entries.get('x1'))?.name).toBe('Milch B')
  })

  it('lokale, noch nicht gesendete Änderung wird von älterer Server-Fassung nicht überschrieben', async () => {
    const { remote } = fakeServer()
    const a = device(remote)
    await a.engine.start('h1')
    await a.engine.write('list_entries', [entry('x1', { name: 'neu' })])
    const local = await a.db.list_entries.get('x1')
    await a.engine.applyRemote('list_entries', [entry('x1', { name: 'alt', client_ts: local!.client_ts - 10, srv: 1 })])
    expect((await a.db.list_entries.get('x1'))?.name).toBe('neu')
  })

  it('Löschen per Grabstein erreicht das andere Handy', async () => {
    const { remote } = fakeServer()
    const a = device(remote)
    const b = device(remote)
    await a.engine.start('h1')
    await b.engine.start('h1')
    await a.engine.write('list_entries', [entry('x1')])
    await a.engine.sync()
    await b.engine.sync()
    await b.engine.write('list_entries', [{ ...(await b.db.list_entries.get('x1'))!, deleted: true }])
    await b.engine.sync()
    await a.engine.sync()
    expect((await a.db.list_entries.get('x1'))?.deleted).toBe(true)
  })

  it('Kategorie-Gedächtnis: zwei Handys lernen dasselbe Wort ohne Konflikt', async () => {
    const { remote, tables } = fakeServer()
    const a = device(remote)
    const b = device(remote)
    await a.engine.start('h1')
    await b.engine.start('h1')
    const mem = (cat: string) => ({ household_id: 'h1', name_key: 'tofu', category_id: cat, client_ts: 0, srv: 0, deleted: false, created_at: '' })
    await a.engine.write('category_memory', [mem('kuehl')])
    await new Promise((r) => setTimeout(r, 5))
    await b.engine.write('category_memory', [mem('sonst')])
    await a.engine.sync()
    await b.engine.sync()
    await a.engine.sync()
    expect(tables.get('category_memory')?.size).toBe(1)
    expect((await a.db.category_memory.get('tofu'))?.category_id).toBe('sonst')
  })
})
