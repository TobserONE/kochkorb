// Live-Test gegen das echte Supabase-Projekt: zwei "Handys" (Browser-Kontexte),
// Registrierung, Haushalt, Einladung, Zusammenführen, Echtzeit-Sync, Offline.
// Läuft nur mit E2E_LIVE=1. Legt zwei Wegwerf-Konten an (kk-e2e-…@example.com);
// die E-Mails stehen danach in test-results/live-accounts.json zum Aufräumen.
// Passwörter werden zufällig erzeugt und nirgends ausgegeben.
import { expect, test, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'

// Neue Konten gibt es nur mit Einladung: E2E_SIGNUP_CODE = Gründungs-Einladung
// (in der App unter Mehr → „Freunde mit eigenem Haushalt einladen“ erzeugen, Code aus dem Link).
test.skip(!process.env.E2E_LIVE || !process.env.E2E_SIGNUP_CODE, 'nur mit E2E_LIVE=1 und E2E_SIGNUP_CODE')
test.setTimeout(120_000)

const run = randomBytes(4).toString('hex')
const accounts = ['a', 'b'].map((x) => ({ email: `kk-e2e-${run}-${x}@example.com`, password: randomBytes(12).toString('base64url') }))
mkdirSync('test-results', { recursive: true })
writeFileSync('test-results/live-accounts.json', JSON.stringify(accounts.map((a) => a.email)))

async function signUp(page: Page, i: number) {
  const acc = accounts[i]
  // Bei Einladung ist "Konto erstellen" schon aktiv, sonst erst umschalten
  if (await page.getByText('Noch kein Konto?').isVisible()) await page.locator('button.btn-ghost', { hasText: 'Konto erstellen' }).click()
  await page.getByLabel('E-Mail-Adresse').fill(acc.email)
  await page.getByLabel('Passwort').fill(acc.password)
  await page.locator('button.btn-primary', { hasText: 'Konto erstellen' }).click()
}

async function add(page: Page, text: string) {
  await page.getByLabel('Eintrag hinzufügen').fill(text)
  await page.getByLabel('Eintrag hinzufügen').press('Enter')
}

const row = (page: Page, name: string) => page.locator('.item-wrap').filter({ has: page.locator('.item-name', { hasText: new RegExp(`^${name}$`) }) })

test('zwei Handys: anlegen, einladen, zusammenführen, sync, offline', async ({ browser }) => {
  const ctxA = await browser.newContext({ ...test.info().project.use })
  const ctxB = await browser.newContext({ ...test.info().project.use })
  const A = await ctxA.newPage()
  const B = await ctxB.newPage()
  const errors: string[] = []
  for (const p of [A, B]) p.on('pageerror', (e) => errors.push(e.message))

  // --- A: Konto + Haushalt
  await A.goto(`./#/einladung/${process.env.E2E_SIGNUP_CODE}`)
  await signUp(A, 0)
  await A.getByLabel('Dein Name').fill('Testperson A')
  await A.getByRole('button', { name: 'Anlegen' }).click()
  await expect(A.getByRole('heading', { name: 'Einkaufsliste' })).toBeVisible({ timeout: 20_000 })

  // --- Zusammenführen + Kategorie
  await add(A, '500 g Mehl')
  await add(A, '0,3 kg Mehl')
  await add(A, 'Milch')
  await expect(row(A, 'Mehl')).toHaveCount(1)
  await expect(row(A, 'Mehl').locator('.item-meta')).toHaveText('800 g')
  await expect(A.locator('section', { has: row(A, 'Milch') }).locator('.cat-header')).toHaveText(/Kühlregal/i)

  // --- Einladungscode holen
  await A.getByRole('button', { name: 'Mehr' }).click()
  await expect(A.locator('.code-box').first()).toHaveText(/^[A-Z0-9]{8}$/, { timeout: 10_000 })
  const code = (await A.locator('.code-box').first().textContent())!.trim()
  await A.getByRole('button', { name: 'Liste' }).click()

  // --- B: über Einladungslink
  await B.goto(`./#/einladung/${code}`)
  await expect(B.getByText('Du wurdest in einen Haushalt eingeladen')).toBeVisible()
  await signUp(B, 1)
  await B.getByLabel('Dein Name').fill('Testperson B')
  await expect(B.getByLabel('Einladungscode')).toHaveValue(code)
  await B.getByRole('button', { name: 'Beitreten' }).click()
  await expect(row(B, 'Mehl').locator('.item-meta')).toHaveText('800 g', { timeout: 20_000 })

  // --- Echtzeit: B hakt ab → A sieht es im Wagen
  await row(B, 'Mehl').getByRole('checkbox').click()
  await expect(row(A, 'Mehl')).toHaveCount(0, { timeout: 15_000 })
  await expect(A.getByRole('button', { name: /Im Wagen \(1\)/ })).toBeVisible()

  // --- Offline: A fügt hinzu, B sieht es erst nach dem Wiederverbinden
  await ctxA.setOffline(true)
  await A.evaluate(() => window.dispatchEvent(new Event('offline')))
  await add(A, '6 Eier')
  await expect(row(A, 'Eier')).toBeVisible()
  await expect(A.getByRole('button', { name: /Offline/ })).toBeVisible({ timeout: 10_000 })
  await B.waitForTimeout(3000)
  await expect(row(B, 'Eier')).toHaveCount(0)
  await ctxA.setOffline(false)
  await A.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(row(B, 'Eier')).toBeVisible({ timeout: 20_000 })

  // --- Mitglieder sichtbar
  await B.getByRole('button', { name: 'Mehr' }).click()
  await expect(B.getByText('Testperson A')).toBeVisible()
  await expect(B.getByText('Testperson B (du)')).toBeVisible()

  await A.screenshot({ path: 'test-results/live-A-liste.png' })
  expect(errors).toEqual([])
  await ctxA.close()
  await ctxB.close()
})
