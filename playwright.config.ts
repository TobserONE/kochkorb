import { defineConfig, devices } from '@playwright/test'

// Testet den Produktions-Build unter /kochkorb/ wie auf GitHub Pages.
export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  use: { baseURL: 'http://localhost:5016/kochkorb/', ...devices['Pixel 7'], locale: 'de-DE', timezoneId: 'Europe/Berlin', channel: process.env.PW_CHANNEL },
  webServer: { command: 'npm run build && npx vite preview --port 5016 --strictPort', url: 'http://localhost:5016/kochkorb/', reuseExistingServer: false, timeout: 120_000 },
})
