# Recon-Karte: Kochkorb (Arbeitsname)

Kein Nachbau einer bestimmten App. Grundlage ist das mit dem Nutzer per
/grill-me abgestimmte Konzept (2026-11-14). Vorbild für den Funktionsumfang
sind gängige Einkaufslisten- und Rezept-Apps (z. B. Chefkoch) – übernommen
werden nur Funktionsideen, keine Namen, Texte, Bilder, Designs oder Daten.
Chefkoch-Inhalte werden nicht abgerufen (keine öffentliche API, kein Scraping).

## Umfang

- **Plattform:** PWA (React + Vite + TS), mobile-first, Deutsch
- **Für:** zwei (oder mehr) Personen in einem Haushalt, private Nutzung
- **Kernschleife:** Rezept wählen → Zutaten (passende Portionen, ohne „hab ich schon“) auf die gemeinsame Liste → im Laden abhaken, beide Handys synchron

## Quellen

| # | Quelle | Erkenntnis |
| --- | --- | --- |
| 1 | /grill-me-Interview | alle Entscheidungen unten |
| 2 | github.com/TobserONE/ResTobNippon | Supabase-Projekt, Sync-Muster (ts/srv), Passwort-Login eines gemeinsamen Kontos |
| 3 | github.com/TobserONE/mondfee | Stack, Deploy per GitHub Actions auf Pages, Testaufbau |
| 4 | Spoonacular-/DeepL-Doku | Rezeptdaten mit metrischen Mengen, Übersetzung |

## Screens

| ID | Screen | Weg | Zweck | Komponenten | Zustände |
| --- | --- | --- | --- | --- | --- |
| S01 | Anmelden | App-Start ohne Sitzung | E-Mail eingeben | Textfeld, Button | leer, sendet, Fehler (Rate-Limit) |
| S02 | Code eingeben | nach S01 | 6-stelligen Code prüfen | Code-Feld, „neu senden“ | falsch, abgelaufen |
| S03 | Haushalt | nach Login ohne Haushalt | anlegen oder per Code beitreten | 2 Karten, Textfeld | Code ungültig |
| S04 | Einkaufsliste | Tab „Liste“ | einkaufen | Schnelleingabe mit Vorschlägen, Kategorie-Gruppen, Zeilen, „Im Wagen“ (eingeklappt), „Einkauf abschließen“, Sync-Punkt | leer, gefüllt, offline, alles abgehakt |
| S05 | Eintrag bearbeiten | Stift/Lang-Druck auf Zeile | Name, Menge, Einheit, Kategorie; Aufschlüsselung nach Rezept | Bottom-Sheet | einzeln, zusammengeführt |
| S06 | Rezepte | Tab „Rezepte“ | suchen, Favoriten, Eigene | Suchfeld, Segment (Entdecken/Favoriten/Eigene), Karten, „+ Rezept“ | leer, lädt, keine Treffer, offline (nur Favoriten/Eigene), Limit erreicht |
| S07 | Rezeptdetail | Karte antippen | ansehen, Portionen ändern | Bild, Portionsregler, Zutaten, Schritte, ♥, „Auf die Liste“, Quelle/Attribution | lädt, Fehler |
| S08 | Rezept bearbeiten | „+ Rezept“ / Bearbeiten | eigenes Rezept | Titel, Foto, Portionen, Zutatenzeilen, Schritte | neu, bearbeiten, löschen |
| S09 | Text-Import | in S08 „Aus Text einfügen“ | kopierten Text zerlegen | großes Textfeld, Vorschau erkannter Zeilen | unerkannte Zeilen markiert |
| S10 | Vorschau „Auf die Liste“ | S07 „Auf die Liste“ | Zutaten an-/abwählen | Checkbox-Liste, Gruppe „Brauchst du davon etwas?“ (Basics, aus), Hinweis „steht schon auf der Liste“ | – |
| S11 | Vorrat | Tab „Vorrat“ | Basics pflegen, „ist leer“ | Liste, Button „leer“, Status „auf der Liste“ | leer, gefüllt |
| S12 | Basic bearbeiten | Basic antippen | Name, Synonyme | Chips-Eingabe | – |
| S13 | Mehr | Tab „Mehr“ | Einstellungen | Liste | – |
| S14 | Kategorien | S13 | Reihenfolge, umbenennen | Drag-Liste | – |
| S15 | Haushalt & Einladen | S13 | Mitglieder, Einladung teilen | Mitgliederliste, Link/Code teilen (Web Share) | – |
| S16 | Einladung annehmen | Einladungslink | Login + Beitritt in einem | wie S01/S02, dann Bestätigung | Code ungültig |

## Abläufe

```
F01 Anmelden                 S01 → S02 → (S03 | S04)                 Taps: 2 + Code
F02 Haushalt anlegen         S03 → S04
F03 Partnerin einladen       S13 → S15 → teilen → (sie) S16 → S04
F04 Eintrag hinzufügen       S04 Schnelleingabe „500 g Hack“ ↵       Taps: 1
    edge: gleiche Zutat offen → wird zusammengeführt; offline → Warteschlange
F05 Einkaufen                S04 antippen = abhaken → „Einkauf abschließen“
    edge: beide haken gleichzeitig ab; offline im Keller
F06 Rezept suchen            S06 → S07 → ♥                           edge: Limit, offline
F07 Eigenes Rezept           S06 → S08 (→ S09 Text-Import) → speichern
F08 Rezept auf die Liste     S07 Portionen → S10 abwählen → S04      Taps: 2–3
    edge: Basics abgewählt, schon auf der Liste, Einheit nicht umrechenbar
F09 Basic ist leer           S11 „leer“ → steht auf S04; abhaken = wieder da
```

## Komponenten

| Komponente | Varianten | Zustände | genutzt auf |
| --- | --- | --- | --- |
| Button | primär, sekundär, ghost, gefährlich | default, gedrückt, fokus, disabled, lädt | alle |
| Listenzeile | normal, zusammengeführt, Basic, abgehakt | wischen, gedrückt | S04 |
| Schnelleingabe | – | leer, Vorschläge offen | S04 |
| Bottom-Sheet | – | offen/zu | S05, S12 |
| Portionsregler | – | min 1 | S07 |
| Rezeptkarte | API, eigen, Favorit | lädt (Skeleton) | S06 |
| Checkbox-Zeile | normal, Basic, „schon auf Liste“ | an/aus | S10 |
| Tab-Leiste | 4 Tabs | aktiv | global |
| Toast mit Rückgängig | – | – | S04, S11 |
| Sync-Punkt | synchron, wartet, offline, Fehler | – | S04 |

## Datenmodell (abgestimmt)

```
Haushalt       name, einladungscode                      confidence: high
Mitglied       haushalt, user, anzeigename
Listeneintrag  name, name_key, menge, einheit, kategorie, rezept (opt.), basic, abgehakt
               → gleiche offene name_key werden in der Anzeige zusammengeführt
Kategorie      name, reihenfolge (pro Haushalt)
Kategorie-Gedächtnis  name_key → kategorie
Rezept         quelle (eigen/spoonacular), titel, bild, portionen, zutaten[], schritte
Favorit        haushalt, rezept
Basic          name, synonyme[]
Rezept-Cache   spoonacular-id → deutsche Fassung (global)
```

Beziehungen: Haushalt 1-n Mitglied, Haushalt 1-n Listeneintrag/Kategorie/Rezept/Basic, Rezept 0-n Listeneintrag.

## Feature-Matrix

Siehe `features.csv`.

## Bewusst nicht in V1

Mehrere Listen · Reihenfolge pro Supermarkt · Rezept wieder von der Liste nehmen · Push ·
Wochenplan · Nährwerte · Import per Rezept-Link · Store-Apps · Gustar.io

## Größe

Screens 16, Abläufe 9, Entitäten 8. Schwierig: Offline-Sync, Mengen-Parser/Zusammenführen,
Übersetzung + API-Limit. Größe: M.
