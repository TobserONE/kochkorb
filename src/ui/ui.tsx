import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Archive, ChefHat, Cloud, CloudOff, ListChecks, Menu, RefreshCw, TriangleAlert } from 'lucide-react'
import { useSyncStatus } from '../data/session'

// ---------------------------------------------------------------- Bottom-Sheet
export function BottomSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const el = ref.current!
    const first = el.querySelector<HTMLElement>('input, select, textarea, button')
    first?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'Tab') {
        const f = [...el.querySelectorAll<HTMLElement>('input, select, textarea, button, [href]')].filter((x) => !x.hasAttribute('disabled'))
        if (!f.length) return
        const [a, b] = [f[0], f[f.length - 1]]
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b.focus() }
        else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a.focus() }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      prev?.focus?.()
    }
  }, [onClose])
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="grip" />
        <h2>{title}</h2>
        {children}
      </div>
    </>
  )
}

// ---------------------------------------------------------------- Toast
interface ToastMsg { id: number; text: string; action?: { label: string; run: () => void } }
const ToastCtx = createContext<(text: string, action?: ToastMsg['action']) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<ToastMsg | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const show = useCallback((text: string, action?: ToastMsg['action']) => {
    clearTimeout(timer.current)
    setMsg({ id: Date.now(), text, action })
    timer.current = setTimeout(() => setMsg(null), 5000)
  }, [])
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div role="status" aria-live="polite">
        {msg && (
          <div className="toast" key={msg.id}>
            <span>{msg.text}</span>
            {msg.action && (
              <button onClick={() => { msg.action!.run(); setMsg(null) }}>{msg.action.label}</button>
            )}
          </div>
        )}
      </div>
    </ToastCtx.Provider>
  )
}
export const useToast = () => useContext(ToastCtx)

// ---------------------------------------------------------------- Sync-Anzeige
export function SyncIndicator({ onRetry }: { onRetry: () => void }) {
  const s = useSyncStatus()
  if (s.state === 'offline') {
    return (
      <button className="sync offline" onClick={onRetry} aria-label={`Offline${s.pending ? `, ${s.pending} Änderungen warten` : ''}`}>
        <CloudOff size={18} aria-hidden /> {s.pending ? `${s.pending} wartend` : 'Offline'}
      </button>
    )
  }
  if (s.state === 'error') {
    return (
      <button className="sync error" onClick={onRetry} aria-label={`Sync-Fehler: ${s.error}. Erneut versuchen`} title={s.error ?? ''}>
        <TriangleAlert size={18} aria-hidden /> Fehler
      </button>
    )
  }
  if (s.state === 'syncing' || s.pending) {
    return (
      <button className="sync waiting" onClick={onRetry} aria-label="Wird abgeglichen">
        <RefreshCw size={18} aria-hidden className="spin-slow" />
      </button>
    )
  }
  return (
    <button className="sync" onClick={onRetry} aria-label="Alles abgeglichen">
      <Cloud size={18} aria-hidden />
    </button>
  )
}

// ---------------------------------------------------------------- Tab-Leiste
export type TabId = 'liste' | 'rezepte' | 'vorrat' | 'mehr'
const TABS: { id: TabId; label: string; Icon: typeof ListChecks }[] = [
  { id: 'liste', label: 'Liste', Icon: ListChecks },
  { id: 'rezepte', label: 'Rezepte', Icon: ChefHat },
  { id: 'vorrat', label: 'Vorrat', Icon: Archive },
  { id: 'mehr', label: 'Mehr', Icon: Menu },
]
export function TabBar({ current, onChange }: { current: TabId; onChange: (t: TabId) => void }) {
  return (
    <nav className="tabbar" aria-label="Hauptnavigation">
      <div className="tabbar-inner">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} className="tab" aria-current={current === id ? 'page' : undefined} onClick={() => onChange(id)}>
            <Icon size={24} aria-hidden strokeWidth={current === id ? 2.4 : 2} />
            {label}
          </button>
        ))}
      </div>
    </nav>
  )
}
