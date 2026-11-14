# Komponenten – Kochkorb

Eigenes Design, kein Nachbau. Icons: **Lucide** (ISC-Lizenz). Schrift: Systemschrift
(offline, keine Lizenzfrage). Tokens: `tokens.json` (hell), `tokens.dark.json` (dunkel),
umgesetzt als CSS-Variablen in `src/styles/tokens.css`. Kein Tailwind (wie Mondfee) –
Komponenten nutzen nur `var(--color-*)`, nie Hex-Werte.

Allgemein: Touch-Ziel ≥ 48 px, Fokus = 2 px Ring `--color-focus` mit 2 px Abstand
(nur `:focus-visible`), Bewegung reduziert bei `prefers-reduced-motion`.

```
Button
  variants  primary (accent), secondary (surface + border), ghost, danger
  sizes     md 44px, lg 52px (Haupt-Aktionen); icon 48×48
  states    default, active (scale .98), focus-visible, disabled (50 % Deckkraft), loading (Spinner, Label bleibt für Screenreader)
  tokens    radius md, type base/600
  a11y      echtes <button>; Icon-Buttons mit aria-label
  used on   alle

TabBar
  4 Tabs: Liste (list-checks), Rezepte (chef-hat), Vorrat (archive), Mehr (menu)
  höhe 64px + safe-area-inset-bottom; aktiv = accent + Label fett
  a11y      <nav aria-label="Hauptnavigation">, aria-current="page"
  used on   global

QuickAdd (Schnelleingabe)
  Textfeld 52px, Plus-Button rechts; Enter = hinzufügen; Vorschlagsliste darunter (max 5)
  states    leer, tippt (Vorschläge), erkannt (Hinweis „500 g · Hack“ in text-muted)
  a11y      role="combobox", aria-expanded, Pfeiltasten in Vorschlägen
  used on   S04

ListRow (Listeneintrag, ggf. zusammengeführt)
  aufbau    Checkbox-Kreis 28px | Name (base) + Menge (sm, muted) | Rezept-Chips (xs) | Stift
  variants  normal, zusammengeführt („500 g · Pizza, Pfannkuchen“), Basic (Vorrat-Icon), abgehakt (durchgestrichen, muted)
  states    gedrückt (surface), wischt (rote Fläche mit Mülleimer), Pending-Sync (kleiner Punkt warning)
  höhe      ≥ 52px
  a11y      ganze Zeile = <button role="checkbox" aria-checked>; Löschen zusätzlich im Bearbeiten-Sheet (Wischen ist nie der einzige Weg)
  used on   S04

CategoryHeader
  type xs/600 uppercase, muted, sticky unter der Kopfzeile
  used on   S04, S14

CartSection („Im Wagen“)
  eingeklappt: „Im Wagen (n)“ + Chevron; ausgeklappt: abgehakte ListRows; Button „Einkauf abschließen“ (secondary)
  a11y      <details>/<summary>-Semantik bzw. aria-expanded
  used on   S04

BottomSheet
  von unten, radius lg oben, shadow pop, Griff-Leiste, max 90vh, Hintergrund abgedunkelt
  a11y      role="dialog" aria-modal, Fokusfalle, Esc/Tap auf Hintergrund schließt, Fokus zurück
  used on   S05, S12, Bestätigungen

Toast (mit Rückgängig)
  unten über der TabBar, 5 s, Aktion „Rückgängig“
  a11y      role="status" aria-live="polite"
  used on   S04, S11, S10

SyncDot
  synchron (nichts/grün), wartet (warning, Zahl), offline (muted, Wolke durchgestrichen), Fehler (danger)
  a11y      aria-label mit Klartext
  used on   Kopfzeile S04

TextField
  höhe 48px, border-input, radius md, Label über dem Feld (sm/600)
  states    default, focus (Ring), error (danger-Rand + Text darunter), disabled
  used on   S01, S03, S05, S08, S12

CodeInput
  6 einzelne Ziffernfelder, autocomplete="one-time-code", inputmode="numeric", Einfügen verteilt die Ziffern
  states    default, falsch (danger + Schütteln), prüft
  used on   S02, S16

Segmented (Entdecken | Favoriten | Eigene)
  höhe 40px, pill, aktiv = surface-raised + shadow card
  a11y      role="tablist"
  used on   S06

RecipeCard
  Bild 16:10 radius md (Platzhalter: Topf-Icon auf accent-soft), Titel (base/600, 2 Zeilen), Meta (Minuten, Quelle-Icon), Herz
  states    lädt (Skeleton), Fehlerbild → Platzhalter
  used on   S06

ServingsStepper
  [−] 4 Portionen [+], min 1, max 50, Buttons 44px
  a11y      aria-live für den Wert
  used on   S07, S10

PickRow (Vorschau-Checkbox)
  Checkbox | „300 g Mehl“ | Hinweis „steht schon auf der Liste“ (xs, accent)
  variants  normal (an), Basic (aus), schon auf Liste (aus, Hinweis)
  used on   S10

EmptyState
  Lucide-Icon 48px in accent-soft-Kreis, Satz (base), optional Button
  Texte (eigene):
    Liste:     „Alles erledigt. Was fehlt euch?“
    Rezepte:   „Noch keine Favoriten – such dir was Leckeres.“
    Eigene:    „Euer erstes eigenes Rezept? Einfach einfügen.“
    Vorrat:    „Hier stehen eure Basics wie Salz und Öl.“
  used on   S04, S06, S11
```
