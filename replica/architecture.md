# Architektur: Kochkorb (eigene App, Funktionsvorbild Einkaufslisten-/Rezept-Apps)

## Stack

| Schicht | Wahl | Warum |
| --- | --- | --- |
| Web/PWA | React 19 + TypeScript + Vite + vite-plugin-pwa | wie Mondfee – bekannt, schnell, Offline per Service Worker |
| Styling | CSS-Variablen (Tokens aus replica-design) + CSS-Module | kein Build-Overhead, Dark Mode per `prefers-color-scheme` |
| Offline-Speicher | Dexie (IndexedDB) | Liste, Rezepte, Warteschlange lokal; App startet ohne Netz |
| Datenbank | Supabase Postgres, Schema `einkauf` im Nihon-Projekt | vorhanden, kostenlos, RLS |
| Auth | Supabase Auth, E-Mail + Passwort, Auto-Bestätigung | Free-Tier erlaubt keine eigenen Mail-Vorlagen (OTP-Code unmöglich ohne eigenes SMTP); Entscheidung 2026-11-14 |
| Realtime | Supabase Realtime (postgres_changes) | Auslöser für Pull; Wahrheit ist der srv-Zeiger |
| Dateien | Supabase Storage, Bucket `einkauf-bilder` (privat) | Fotos eigener Rezepte |
| Server-Logik | Supabase Edge Functions (Deno) | Spoonacular-/DeepL-Keys bleiben serverseitig |
| Rezepte | Spoonacular (Free) + DeepL API Free | strukturierte metrische Mengen + Deutsch |
| Payments / E-Mail / Jobs | keine / Supabase-Auth-Mail / keine | nicht nötig |
| Hosting | GitHub Pages via GitHub Actions | wie Mondfee, 0 € |
| Tests | Vitest (Parser, Zusammenführen, Sync-Merge) + Playwright (Abläufe) | wie Mondfee |

## Schema

Tabellen: 10 (`households`, `members`, `categories`, `category_memory`, `basics`,
`recipes`, `list_entries` + nur-Server: `recipe_cache`, `translations`, `api_usage`).
Zugriff: **Postgres RLS** über `einkauf.is_member(household_id)`.
SQL: `supabase/migrations/0001_einkauf_init.sql`.

Wichtige Modell-Entscheidungen:
- **Listeneintrag = Teil.** Jede Zeile in `list_entries` ist ein Teil mit Menge/Einheit/Rezept.
  Zusammenführen passiert in der **Anzeige** (offene Einträge mit gleichem `name_key`).
  Dadurch entstehen keine Schreibkonflikte, wenn zwei Handys offline dasselbe hinzufügen,
  und die Aufschlüsselung nach Rezept ist gratis. „Menge bearbeiten“ auf einer
  zusammengeführten Zeile ersetzt die Teile durch einen manuellen Teil.
- **Favoriten = Spalte `recipes.favorite`.** Von Spoonacular-Rezepten nur ID, Titel, Bild-URL (Bedingungen:
  sonst max. 1 h Cache); Inhalt wird beim Öffnen frisch geladen. Edge Function nur für Haushaltsmitglieder.
- **Basic „auf der Liste“** wird abgeleitet: offener `list_entries`-Eintrag mit `basic_id`.
  Kein eigener Status.
- **Sync-Spalten** `client_ts` (Gerät, gewinnt), `srv` (Server, Abhol-Zeiger), `deleted`
  (Grabstein). Ein Trigger verwirft ältere Fassungen.

## API

Datenzugriff läuft überwiegend direkt per supabase-js gegen PostgREST (Schema `einkauf`), abgesichert durch RLS.

| Methode/Pfad | macht | wer | Eingabe | Ausgabe | Flow |
| --- | --- | --- | --- | --- | --- |
| Auth `signUp` | Konto anlegen (sofort bestätigt) | jeder | email, password | Session | F01 |
| Auth `signInWithPassword` | Anmelden | jeder | email, password | Session | F01 |
| RPC `create_household` | Haushalt + Startkategorien + Basics | angemeldet | name, display_name | uuid | F02 |
| RPC `join_household` | per Code beitreten | angemeldet | code, display_name | uuid | F03 |
| RPC `new_invite_code` | Code erneuern | Mitglied | household | code | F03 |
| GET `<tabelle>?household_id=eq.X&srv=gt.Z` | Delta holen (pro Sync-Tabelle) | Mitglied | Zeiger | Zeilen | Sync |
| POST `<tabelle>` upsert (Prefer: merge-duplicates) | Warteschlange hochladen | Mitglied | Zeilen | – | Sync |
| Realtime-Kanal `einkauf:<household>` | Änderung gemeldet → Pull | Mitglied | – | Event | Sync |
| Storage PUT `einkauf-bilder/<h>/<recipe>.jpg` | Foto hochladen (≤ 2 MB, JPEG/WebP, clientseitig auf 1280 px) | Mitglied | Datei | Pfad | F07 |
| Edge `POST /functions/v1/recipe-search` | DE-Suchbegriff → EN (DeepL) → Spoonacular complexSearch → Titel DE (Cache) | angemeldet (JWT) | q, offset | [{id,title,image,minutes}] | F06 |
| Edge `POST /functions/v1/recipe-detail` | Rezept holen, übersetzen, in `recipe_cache` | angemeldet (JWT) | id | Rezept (DE, metrisch) | F06/F08 |

Webhooks: keine. Jobs: keine (Cache verfällt nach 30 Tagen beim nächsten Abruf).

## Was weh tun kann

- **Offline/Konflikte:** Geräte-Uhren weichen ab → `client_ts` entscheidet nur Konflikte derselben Zeile; Abholen nur über server-seitiges `srv` (Muster aus Nihon-Pass). Löschen nur per Grabstein.
- **Races:** Zusammenführen in der Anzeige statt in der Datenbank → keine Doppel-Updates. Kategorie-Gedächtnis per Upsert auf `(household_id, name_key)`.
- **Realtime:** Kanal kann still sterben (Handy im Standby) → beim Fokus/Online-Event immer Pull; Realtime ist nur ein Beschleuniger.
- **Rate-Limits:** Spoonacular Free (laut Drittquellen 50–150 Punkte/Tag; im Konto prüfen) → `api_usage` zählt mit; Detail-Cache; Suche mit Debounce. Bei Limit: freundlicher Hinweis, Favoriten/Eigene gehen weiter. DeepL 500 000 Zeichen/Monat → `translations`-Cache per Hash.
- **E-Mail-Versand:** eingebautes Supabase-SMTP hat ein enges Stundenlimit → reicht für 2 Personen; bei Bedarf Resend.
- **Auth im geteilten Projekt:** Passwort-Login wie Nihon-Pass; „Confirm email“ ist aus (mailer_autoconfirm), damit kein Link auf localhost:3000 verschickt wird. Kein „Passwort vergessen“ in V1 (Reset per Dashboard). Später möglich: eigenes SMTP (z. B. Gmail) → OTP-Code-Login.
- **Wer darf ein Konto anlegen?** Ohne weitere Maßnahme kann sich jeder per OTP ein (leeres) Konto anlegen; sehen kann er dank RLS nichts – weder hier noch in Nihon-Pass. Optional: Auth-Hook „Before User Created“ mit E-Mail-Allowlist. Entscheidung in Schritt 1.
- **Einheiten/Parser:** „1 Prise“, „½ TL“, „2–3 Zehen“, „etwas Salz“, „Salz und Pfeffer“ → Parser mit Bruch-/Bereichs-Unterstützung, unerkanntes bleibt als Name ohne Menge. Hohe Testabdeckung.
- **Übersetzung:** „cups“ etc. vermeidet Spoonacular-`measures.metric`; Zutatennamen werden pro Name gecacht, damit Basics-Synonyme greifen.
- **iOS-PWA:** Storage kann bei Nichtnutzung geleert werden → Server ist Wahrheit; nach Leerung kompletter Pull.
- **DSGVO:** Daten in Frankfurt; „Konto löschen“ = Mitgliedschaft entfernen + Auth-User löschen (per Supabase-Dashboard in V1).
- Zeitzonen: nur Zeitstempel in UTC, keine Termine → unkritisch.

## Bauplan

1. **Vertikaler Schnitt (Schritt 1 – testbar):** S01, S02, S03, S04, S05, S13, S15, S16 ·
   Tabellen households, members, categories, category_memory, list_entries ·
   RPCs, Sync-Engine, Realtime, Zusammenführen, Kategorien, PWA, Deploy auf Pages.
2. **Rezepte (Schritt 2):** S06, S07, S08, S09 · recipes, Storage, Edge Functions, Cache.
3. **Rezept → Liste (Schritt 3):** S10 · Herkunft am Eintrag, Portionsumrechnung.
4. **Basics (Schritt 4):** S11, S12, Basics-Gruppe in S10 · basics.
5. Should-haves: Kategorie-Drag & Drop (S14), Vorschläge, Sync-Punkt, Dark Mode.
6. Später: Ergebnisse aus replica-entrepreneur (optional).
