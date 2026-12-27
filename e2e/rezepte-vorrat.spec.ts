// Rezepte und Vorrat im echten Build, aber mit simuliertem Supabase: keine Konten, keine echten Daten.
import { expect, test, type Page } from '@playwright/test'

const H = '00000000-0000-4000-8000-000000000001'
const U = '00000000-0000-4000-8000-000000000002'
const base = (id: string, srv: number) => ({ id, household_id: H, client_ts: 1, srv, deleted: false, created_at: '2026-01-01T00:00:00Z' })
const recipe = (id: string, srv: number, title: string, source: string) => ({
  ...base(id, srv), title, source, external_id: source === 'eigen' ? null : '7', image_path: null, image_url: null, servings: 2, ready_minutes: null,
  ingredients: [{ amount: 1, unit: null, name: 'Zwiebel', note: null }], steps: [], source_url: null, attribution: null, favorite: true, created_by: null,
})
const DATA: Record<string, unknown[]> = {
  members: [{ household_id: H, user_id: U, display_name: 'Test' }],
  households: [{ id: H, name: 'Testhaushalt', invite_code: 'ABCD2345' }],
  categories: [['c1', 'Kühlregal', 10], ['c2', 'Backen & Gewürze', 20], ['c3', 'Drogerie & Haushalt', 30], ['c4', 'Sonstiges', 40]]
    .map(([id, name, sort_order], i) => ({ ...base(id as string, i + 1), name, sort_order })),
  basics: ['Salz', 'Mehl', 'Butter', 'Spülmittel', 'Dingsbums'].map((name, i) => ({ ...base(`b${i}`, i + 1), name, synonyms: [] })),
  recipes: [recipe('r1', 1, 'Zwiebelsuppe', 'eigen'), recipe('r2', 2, 'Alter Online-Favorit', 'spoonacular')],
  category_memory: [], list_entries: [],
}

async function start(page: Page, hash = '') {
  const errors: string[] = []
  const calls: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.routeWebSocket(/realtime/, () => {})
  await page.route(/\/(rest|auth|functions|storage)\/v1\//, async (route) => {
    const url = new URL(route.request().url())
    calls.push(url.pathname)
    const table = url.pathname.split('/').pop()!
    const after = Number(url.searchParams.get('srv')?.replace('gt.', '') ?? 0)
    const rows = (DATA[table] ?? []).filter((r) => !after || (r as { srv: number }).srv > after)
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: route.request().method() === 'GET' ? rows : [] })
  })
  await page.addInitScript((user) => {
    localStorage.setItem('kochkorb-auth', JSON.stringify({
      access_token: 'test', refresh_token: 'test', token_type: 'bearer', expires_in: 999999, expires_at: 4102444800,
      user: { id: user, email: 'test@example.com', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01' },
    }))
  }, U)
  await page.goto(`./${hash}`)
  return { errors, calls }
}

test('Rezept diktieren, prüfen, speichern – ohne Online-Suche', async ({ page }) => {
  const { errors, calls } = await start(page)
  await page.getByRole('button', { name: 'Rezepte' }).click()
  await expect(page.getByText('Zwiebelsuppe')).toBeVisible()
  await expect(page.getByText('Alter Online-Favorit')).toHaveCount(0)
  await expect(page.getByText('Entdecken')).toHaveCount(0)

  await page.getByRole('button', { name: 'Eigenes Rezept anlegen' }).click()
  await page.screenshot({ path: 'test-results/neu-text.png' })
  await page.getByLabel('Rezept einfügen oder diktieren').fill('Pfannkuchen für 4 Personen. Zutaten 250 g Mehl, 3 Eier, 500 ml Milch und Salz. Zubereitung Alles verrühren. In der Pfanne backen.')
  await expect(page.getByRole('status').filter({ hasText: 'Erkannt' })).toHaveText('Erkannt: Pfannkuchen · 4 Zutaten · 2 Schritte · 4 Portionen')
  await page.getByRole('button', { name: 'Weiter' }).click()
  await expect(page.getByLabel('Name')).toHaveValue('Pfannkuchen')
  await expect(page.getByLabel('Minuten')).toBeHidden()
  await page.screenshot({ path: 'test-results/neu-pruefen.png', fullPage: true })
  await page.getByRole('button', { name: 'Speichern' }).click()
  await page.getByText('Pfannkuchen').click()
  await expect(page.locator('.ingredients li')).toHaveText(['250 g Mehl', '3 Eier', '500 ml Milch', 'Salz'])
  await expect(page.locator('.steps li')).toHaveCount(2)
  await page.getByRole('button', { name: 'Als Favorit merken' }).click()
  await expect(page.getByRole('button', { name: 'Aus Favoriten entfernen' })).toBeVisible()
  expect(calls.filter((c) => c.includes('/functions/'))).toEqual([])
  expect(errors).toEqual([])
})

const LINK = '#/rezept?name=Tomatensalat&portionen=2&minuten=10&zutaten=500%20g%20Tomaten%7C1%20Zwiebel&schritte=Schneiden.%7CMischen.'

test('Rezept-Link beim Start, bei offener App und im Textfeld', async ({ page }) => {
  const { errors } = await start(page, LINK)
  await expect(page.getByLabel('Name')).toHaveValue('Tomatensalat')
  await expect(page.getByLabel('Portionen')).toHaveValue('2')
  await expect(page.getByLabel('Minuten')).toHaveValue('10')
  expect(page.url()).not.toContain('rezept?')
  await page.getByRole('button', { name: 'Speichern' }).click()
  await expect(page.locator('.recipe-title', { hasText: 'Tomatensalat' })).toBeVisible()

  await page.getByRole('button', { name: 'Liste' }).click()
  await page.evaluate((h) => { location.hash = h }, LINK.replace('Tomatensalat', 'Gurkensalat'))
  await expect(page.getByLabel('Name')).toHaveValue('Gurkensalat')
  await page.getByRole('button', { name: 'Zurück' }).click()
  await expect(page.getByRole('heading', { name: 'Rezepte' })).toBeVisible()
  await expect(page.locator('.recipe-title', { hasText: 'Gurkensalat' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Eigenes Rezept anlegen' }).click()
  await page.getByLabel('Rezept einfügen oder diktieren').fill(`https://tobserone.github.io/kochkorb/${LINK}`)
  await page.getByRole('button', { name: 'Weiter' }).click()
  await expect(page.getByLabel('Name')).toHaveValue('Tomatensalat')
  expect(errors).toEqual([])
})

test('Vorrat nach Kategorien, eigene Wahl bleibt', async ({ page }) => {
  const { errors } = await start(page)
  await page.getByRole('button', { name: 'Vorrat' }).click()
  await expect(page.locator('.cat-header')).toHaveText(['Kühlregal', 'Backen & Gewürze', 'Drogerie & Haushalt', 'Sonstiges'])
  const inCat = (cat: string) => page.getByRole('region', { name: cat }).locator('.pantry-name')
  await expect(inCat('Backen & Gewürze')).toHaveText(['Mehl', 'Salz'])
  await page.screenshot({ path: 'test-results/vorrat.png', fullPage: true })

  await page.getByRole('button', { name: 'Dingsbums', exact: true }).click()
  await page.getByLabel('Kategorie').selectOption({ label: 'Drogerie & Haushalt' })
  await page.screenshot({ path: 'test-results/vorrat-bearbeiten.png' })
  await page.getByRole('button', { name: 'Speichern' }).click()
  await expect(inCat('Drogerie & Haushalt')).toHaveText(['Dingsbums', 'Spülmittel'])

  // Gilt auch auf der Einkaufsliste
  await page.getByRole('button', { name: 'Dingsbums ist leer – auf die Liste' }).click()
  await page.getByRole('button', { name: 'Liste', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Drogerie & Haushalt' })).toContainText('Dingsbums')
  expect(errors).toEqual([])
})
