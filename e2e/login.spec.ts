import { expect, test } from '@playwright/test'
import { mockGoogle, signIn, accountKey } from './auth-helpers'
import { demoState } from '../src/integrations/local/demo'

test('login protects routes, denied identity stays outside and creates no cloud document', async ({
  page,
}) => {
  const cloud = await mockGoogle(page)
  cloud.deny()
  await page.goto('/projects')
  await expect(page).toHaveURL(/\/login$/)
  await signIn(page)
  await expect(page.getByRole('alert')).toContainText('connexion Google n’a pas abouti')
  await expect(page.getByRole('navigation')).toHaveCount(0)
  expect(cloud.created).toBe(false)
})

test('logout hides data, a second account starts empty and first account data stays intact', async ({
  page,
}, testInfo) => {
  const cloud = await mockGoogle(page, demoState())
  await page.goto('/settings')
  await signIn(page)
  await expect(page.getByText('google-test-user@example.com', { exact: false })).toBeVisible()
  const original = await page.evaluate((key) => localStorage.getItem(key), accountKey)
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  await expect(page.getByRole('heading', { name: 'Se connecter à Cap' })).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await page.screenshot({ path: `test-results/login-${testInfo.project.name}.png` })
  cloud.switchAccount()
  await signIn(page)
  await expect(page.getByText('second-user@example.com', { exact: false })).toBeVisible()
  expect(await page.evaluate((key) => localStorage.getItem(key), accountKey)).toBe(original)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('e2e-only-token')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Se connecter à Cap' })).toBeVisible()
})

test('legacy records require an explicit recovery choice and remain on disk', async ({ page }) => {
  await mockGoogle(page)
  await page.addInitScript(
    (state) => localStorage.setItem('cap.workspace.v1', JSON.stringify(state)),
    demoState(),
  )
  await page.goto('/')
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Retrouver tes données' })).toBeVisible()
  await page.getByRole('button', { name: 'Conserver mes données', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Aujourd’hui', exact: true })).toBeVisible()
  expect(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).tasks.length, accountKey),
  ).toBeGreaterThan(0)
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('cap.workspace.v1')!).tasks.length),
  ).toBeGreaterThan(0)
})
