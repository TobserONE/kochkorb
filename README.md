# Kochkorb

Gemeinsame Einkaufsliste mit Rezepten – als PWA für zwei (oder mehr) Personen in einem Haushalt.

- **Liste:** Schnelleingabe mit Mengenerkennung („500 g Hack“), gleiche Zutaten werden zusammengeführt (200 g + 0,3 kg Mehl = 500 g), automatische Kategorien, „Im Wagen“, Echtzeit-Sync, offline nutzbar.
- **Haushalt:** Anmeldung mit E-Mail + Passwort, Einladung per Link/Code.
- **Rezepte:** eigene Rezepte aus eingefügtem oder diktiertem Text, Favoriten, Rezept → Liste mit Vorschau.
- **Vorrat:** Basics nach denselben Kategorien wie die Liste, „Leer“ setzt sie auf die Liste.

## Rezept-Link

Ein Link öffnet das Formular vorausgefüllt, gespeichert wird erst per Knopf. Alles hinter `#` bleibt im Browser.

```
https://tobserone.github.io/kochkorb/#/rezept?name=Pfannkuchen&portionen=4&minuten=30&zutaten=250%20g%20Mehl%7C3%20Eier&schritte=Verr%C3%BChren.%7CBacken.
```

Mehrere Zutaten und Schritte trennt `|` (kodiert `%7C`), alle Werte sind URL-kodiert, optional gibt es `quelle` (http/https). Die Anleitung für Claude lässt sich in der App unter Rezepte → „+“ kopieren (`src/lib/recipeLink.ts`).

## Entwicklung

```bash
cp .env.example .env.local   # VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY eintragen
npm install
npm run dev                  # http://localhost:5015
npm test                     # Unit-Tests (Parser, Zusammenführen, Sync)
E2E_LIVE=1 npx playwright test e2e/live-sync.spec.ts   # Live-Test gegen Supabase (legt Wegwerf-Konten an)
```

Datenbank: `supabase/migrations/` (Schema `einkauf`, RLS pro Haushalt). Planung: `replica/`.
Veröffentlichung: GitHub Actions → GitHub Pages bei jedem Push auf `main`.
