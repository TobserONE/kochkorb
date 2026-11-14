// Offline-first-Sync (Muster aus Nihon-Pass):
//  - Jede lokale Änderung landet sofort in Dexie + Outbox (client_ts = jetzt).
//  - push(): Outbox → Upsert. Der Server verwirft ältere Fassungen (Trigger).
//  - pull(): je Tabelle alles mit srv > Zeiger. srv setzt nur der Server.
//  - Realtime meldet "es hat sich etwas geändert" → pull(). Fällt Realtime
//    aus (Standby), holt der Pull beim Fokus/Online alles nach.
//  - Konflikt lokal: Hat eine Zeile noch ungesendete Änderungen mit neuerem
//    client_ts, gewinnt die lokale Fassung, bis sie hochgeladen ist.

import { db as defaultDb, localKey, type KochkorbDB } from './db'
import { SYNC_TABLES, type SyncTable } from './types'

type Row = Record<string, any>

export interface Remote {
  upsert(table: SyncTable, rows: Row[]): Promise<void>
  pull(table: SyncTable, householdId: string, afterSrv: number): Promise<Row[]>
  subscribe(householdId: string, onChange: () => void): () => void
}

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error'

export interface SyncStatus {
  state: SyncState
  pending: number
  lastSync: number | null
  error: string | null
}

const PAGE = 1000

export class SyncEngine {
  private householdId: string | null = null
  private unsub: (() => void) | null = null
  private running: Promise<void> | null = null
  private again = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private listeners = new Set<(s: SyncStatus) => void>()
  status: SyncStatus = { state: 'idle', pending: 0, lastSync: null, error: null }

  constructor(
    private remote: Remote,
    private db: KochkorbDB = defaultDb,
    private isOnline: () => boolean = () => (typeof navigator === 'undefined' ? true : navigator.onLine),
  ) {}

  onStatus(fn: (s: SyncStatus) => void) {
    this.listeners.add(fn)
    fn(this.status)
    return () => this.listeners.delete(fn)
  }

  private emit(patch: Partial<SyncStatus>) {
    this.status = { ...this.status, ...patch }
    for (const l of this.listeners) l(this.status)
  }

  async start(householdId: string) {
    this.stop()
    this.householdId = householdId
    this.unsub = this.remote.subscribe(householdId, () => this.schedule(150))
    await this.refreshPending()
    return this.sync()
  }

  stop() {
    this.unsub?.()
    this.unsub = null
    this.householdId = null
    if (this.timer) clearTimeout(this.timer)
  }

  /** Gebündelt synchronisieren (nicht bei jedem Tastendruck). */
  schedule(ms = 400) {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.sync(), ms)
  }

  /** Lokale Änderung speichern + zum Hochladen vormerken. */
  async write(table: SyncTable, rows: Row[]) {
    const now = Date.now()
    await this.db.transaction('rw', [this.db.table(table), this.db.outbox], async () => {
      for (const r of rows) {
        // client_ts streng steigend, auch bei mehreren Änderungen in derselben ms
        const prev = await this.db.table(table).get(localKey(table, r))
        const ts = Math.max(now, (prev?.client_ts ?? 0) + 1)
        await this.db.table(table).put({ ...r, client_ts: ts })
        await this.db.outbox.add({ table, key: localKey(table, r) })
      }
    })
    await this.refreshPending()
    this.schedule()
  }

  private async refreshPending() {
    this.emit({ pending: await this.db.outbox.count() })
  }

  async sync(): Promise<void> {
    if (this.running) {
      this.again = true
      return this.running
    }
    this.running = (async () => {
      do {
        this.again = false
        await this.runOnce()
      } while (this.again)
    })().finally(() => {
      this.running = null
    })
    return this.running
  }

  private async runOnce() {
    const h = this.householdId
    if (!h) return
    if (!this.isOnline()) {
      this.emit({ state: 'offline' })
      return
    }
    this.emit({ state: 'syncing', error: null })
    try {
      await this.push()
      for (const t of SYNC_TABLES) await this.pullTable(t, h)
      await this.refreshPending()
      this.emit({ state: 'idle', lastSync: Date.now() })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      this.emit({ state: this.isOnline() ? 'error' : 'offline', error: msg })
    }
  }

  private async push() {
    const items = await this.db.outbox.orderBy('seq').toArray()
    if (!items.length) return
    const maxSeq = items[items.length - 1].seq!
    const byTable = new Map<SyncTable, Set<string>>()
    for (const it of items) {
      if (!byTable.has(it.table)) byTable.set(it.table, new Set())
      byTable.get(it.table)!.add(it.key)
    }
    for (const t of SYNC_TABLES) {
      const keys = byTable.get(t)
      if (!keys) continue
      const rows = (await this.db.table(t).bulkGet([...keys])).filter(Boolean) as Row[]
      if (!rows.length) continue
      await this.remote.upsert(t, rows.map((r) => toServer(t, r)))
    }
    await this.db.outbox.where('seq').belowOrEqual(maxSeq).delete()
  }

  private async pullTable(t: SyncTable, h: string) {
    const cursorKey = `cursor:${t}`
    let cursor = ((await this.db.meta.get(cursorKey))?.value as number | undefined) ?? 0
    for (;;) {
      const rows = await this.remote.pull(t, h, cursor)
      if (!rows.length) break
      await this.applyRemote(t, rows)
      cursor = Math.max(cursor, ...rows.map((r) => Number(r.srv)))
      await this.db.meta.put({ key: cursorKey, value: cursor })
      if (rows.length < PAGE) break
    }
  }

  /** Eingehende Zeilen übernehmen – außer lokal Neueres wartet noch aufs Hochladen. */
  async applyRemote(t: SyncTable, rows: Row[]) {
    await this.db.transaction('rw', [this.db.table(t), this.db.outbox], async () => {
      for (const remote of rows) {
        const key = localKey(t, remote)
        const local = await this.db.table(t).get(key)
        if (local) {
          const pending = await this.db.outbox.where({ table: t, key }).count()
          if (pending && Number(local.client_ts) > Number(remote.client_ts)) continue
        }
        await this.db.table(t).put(fromServer(t, remote))
      }
    })
  }

  /** Nach dem Abmelden / Haushaltswechsel alles neu holen. */
  async resetCursors() {
    for (const t of SYNC_TABLES) await this.db.meta.put({ key: `cursor:${t}`, value: 0 })
  }
}

function toServer(t: SyncTable, r: Row): Row {
  const out = { ...r }
  delete out.srv // setzt nur der Server
  delete out.updated_at
  if (t === 'category_memory') delete out.id // Upsert über (household_id, name_key)
  return out
}

function fromServer(_t: SyncTable, r: Row): Row {
  const out = { ...r, srv: Number(r.srv), client_ts: Number(r.client_ts) }
  if ('amount' in out && out.amount !== null) out.amount = Number(out.amount)
  return out
}
