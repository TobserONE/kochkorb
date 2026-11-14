# Kochkorb

Gemeinsame Einkaufsliste mit Rezepten – als PWA für zwei (oder mehr) Personen in einem Haushalt.

- **Liste:** Schnelleingabe mit Mengenerkennung („500 g Hack“), gleiche Zutaten werden zusammengeführt (200 g + 0,3 kg Mehl = 500 g), automatische Kategorien, „Im Wagen“, Echtzeit-Sync, offline nutzbar.
- **Haushalt:** Anmeldung mit E-Mail + Passwort, Einladung per Link/Code.
- **Kommt noch:** Rezepte (Spoonacular + DeepL, eigene Rezepte, Text-Import), Rezept → Liste mit Vorschau, Vorrat/Basics.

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
