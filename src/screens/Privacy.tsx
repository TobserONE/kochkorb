import { useEffect, useRef } from 'react'
import { ArrowLeft } from 'lucide-react'

// Verantwortliche Person: kommt aus der Umgebungsvariable (GitHub-Repo-Variable beim Deploy),
// damit Name und Kontakt nicht fest im Code stehen. Fehlt sie, ist das sichtbar markiert.
// „|“ trennt Zeilen, z. B. „Max Muster | E-Mail: max@beispiel.de“
const CONTACT = import.meta.env.VITE_DATENSCHUTZ_KONTAKT?.split('|').map((s) => s.trim()).filter(Boolean).join('\n')
const STAND = '15. November 2026'

/** Datenschutzhinweis – erreichbar vom Anmeldebildschirm und unter „Mehr“. */
export function PrivacyPage({ onClose }: { onClose: () => void }) {
  // Handy-Zurück schließt die Seite
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    history.pushState({ overlay: 'datenschutz' }, '')
    const onPop = () => close.current()
    window.addEventListener('popstate', onPop)
    window.scrollTo(0, 0)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  return (
    <div className="page prose">
      <header className="topbar">
        <button className="icon-btn" aria-label="Zurück" onClick={() => history.back()}><ArrowLeft size={24} aria-hidden /></button>
        <h1 style={{ fontSize: 'var(--text-lg)' }}>Datenschutz</h1>
      </header>

      <p>Kochkorb ist eine private, kostenlose App für eine gemeinsame Einkaufsliste und Rezepte. Hier steht, welche Daten dabei anfallen und was mit ihnen passiert.</p>

      <h2>Verantwortlich</h2>
      {CONTACT
        ? <p style={{ whiteSpace: 'pre-line' }}>{CONTACT}</p>
        : <p className="error-text">Name und Kontakt der verantwortlichen Person fehlen noch (Variable VITE_DATENSCHUTZ_KONTAKT).</p>}

      <h2>Welche Daten gespeichert werden</h2>
      <ul>
        <li><strong>Konto:</strong> E-Mail-Adresse und Passwort (nur verschlüsselt gespeichert, niemand kann es lesen).</li>
        <li><strong>Haushalt:</strong> der Name des Haushalts, eure Anzeigenamen und wer Mitglied ist.</li>
        <li><strong>Inhalte:</strong> Einkaufsliste, Kategorien, Vorrat, eigene Rezepte und deren Fotos, gemerkte Favoriten.</li>
        <li><strong>Technisch:</strong> Beim Aufruf verarbeiten die Server deine IP-Adresse und Geräteinfos (Server-Logs), damit die App ausgeliefert und abgesichert werden kann.</li>
      </ul>
      <p>Alle Mitglieder eines Haushalts sehen alle Inhalte dieses Haushalts und die Anzeigenamen der anderen Mitglieder. Andere Haushalte sehen nichts davon.</p>

      <h2>Wozu</h2>
      <p>Nur, um die App bereitzustellen: anmelden, Liste und Rezepte speichern und zwischen euren Geräten abgleichen (Art. 6 Abs. 1 lit. b DSGVO). Server-Logs dienen dem sicheren Betrieb (Art. 6 Abs. 1 lit. f DSGVO). Es gibt keine Werbung, kein Tracking, keine Cookies und keine Analyse.</p>

      <h2>Auf deinem Gerät</h2>
      <p>Damit die Liste auch ohne Internet funktioniert, speichert die App eure Daten zusätzlich im Browser-Speicher deines Geräts. Beim Abmelden oder Löschen des Kontos wird er geleert.</p>

      <h2>Dienste, die wir nutzen</h2>
      <ul>
        <li><strong>Supabase</strong> (Supabase Inc., USA) – Datenbank, Anmeldung und Fotos. Die Daten liegen auf Servern in Frankfurt (EU).</li>
        <li><strong>GitHub Pages</strong> (GitHub Inc., USA) – liefert die App selbst aus und verarbeitet dabei deine IP-Adresse.</li>
        <li><strong>spoonacular</strong> (USA) – Rezeptsuche. Übermittelt werden nur dein Suchbegriff und die Rezept-Nummer, über unseren Server, nicht deine Daten. Rezeptbilder lädt dein Gerät direkt von spoonacular, dabei sieht spoonacular deine IP-Adresse.</li>
        <li><strong>DeepL</strong> (DeepL SE, Köln) – übersetzt Suchbegriffe und Rezepttexte. Gib in die Rezeptsuche bitte keine persönlichen Daten ein.</li>
      </ul>
      <p>Für Dienste in den USA gelten die Standardvertragsklauseln der EU bzw. das EU-US Data Privacy Framework.</p>

      <h2>Wie lange</h2>
      <p>Solange dein Konto besteht. Gelöschte Einträge bleiben für den Abgleich zwischen den Geräten als „gelöscht“ markiert im Haushalt gespeichert, bis der Haushalt gelöscht wird. Rezepte aus der Suche werden höchstens eine Stunde zwischengespeichert.</p>

      <h2>Deine Rechte</h2>
      <p>Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch. Melde dich dafür bei der verantwortlichen Person oben. Außerdem kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren.</p>
      <p><strong>Konto löschen</strong> kannst du jederzeit selbst unter „Mehr“. Bist du allein in deinem Haushalt, wird der Haushalt mit allen Listen, Rezepten und Fotos gelöscht. In einem gemeinsamen Haushalt trittst du aus. Was du dort eingetragen hast, bleibt für die anderen erhalten.</p>

      <p className="xs muted">Stand: {STAND}</p>
    </div>
  )
}
