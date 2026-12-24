import { expect, test } from '@playwright/test'
import { mockGoogle, signIn } from './auth-helpers'

// This suite exercises the real app adapter with a mocked GIS script and HTTP server.
// It is NOT a live Google authorization or cloud verification test.
test('configure Google, create a document, sync, resolve a conflict and reconnect after reload', async ({
  page,
}, testInfo) => {
  test.setTimeout(90000)
  const cloud = await mockGoogle(page)
  const tables = cloud.tables
  await page.goto('/settings')
  await signIn(page)
  const panel = page.getByRole('region', { name: 'Compte et synchronisation', exact: true })
  await expect(panel.getByRole('link', { name: 'Ouvrir mon document Google Sheets' })).toBeVisible()
  await page.getByRole('button', { name: 'Capture rapide' }).click()
  await page.getByLabel('Que veux-tu faire ?').fill('Préparer mon prochain atelier')
  await page.getByRole('button', { name: 'Ajouter la tâche', exact: true }).click()
  await expect(panel.getByText('Des modifications sont à synchroniser.')).toBeVisible()
  await panel.getByRole('button', { name: 'Synchroniser' }).click()
  await expect(panel.getByRole('heading', { name: 'Vérifier les changements' })).toBeVisible()
  await panel.getByRole('button', { name: 'Confirmer la synchronisation' }).click()
  await expect(
    panel.getByText('Ta copie locale est à jour avec la dernière synchronisation.'),
  ).toBeVisible()
  expect(cloud.writes).toBe(1)
  const titleColumn = tables.Tasks[0].indexOf('title')
  expect(tables.Tasks[1][titleColumn]).toBe('Préparer mon prochain atelier')
  // A remote edit by another authorized tool, deliberately without changing Metadata.
  tables.Tasks[1][titleColumn] = 'Atelier modifié dans Google'
  await page.getByRole('navigation').getByRole('link', { name: 'Mes tâches' }).click()
  await page.getByRole('button', { name: /^Préparer mon prochain atelier/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Modifier', exact: true }).click()
  await page.getByLabel('Que veux-tu faire ?').fill('Atelier modifié sur cet appareil')
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click()
  await page.goto('/settings')
  // Reload intentionally lost the token; the app must ask Google again.
  await signIn(page)
  await panel.getByRole('button', { name: 'Synchroniser' }).click()
  await expect(panel.getByText('1 conflit(s) à résoudre')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Confirmer la synchronisation' })).toBeDisabled()
  await panel.getByLabel('Version Google', { exact: true }).check()
  await page.screenshot({ path: `test-results/google-conflict-${testInfo.project.name}.png` })
  await panel.getByRole('button', { name: 'Confirmer la synchronisation' }).click()
  await expect(
    panel.getByText('Ta copie locale est à jour avec la dernière synchronisation.'),
  ).toBeVisible()
  expect(cloud.writes).toBe(1) // Choosing the remote version requires no cloud overwrite.
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('cap.workspace.v1:google-test-user')!),
  )
  expect(saved.tasks[0].title).toBe('Atelier modifié dans Google')
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('e2e-only-token')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Se connecter à Cap' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
})
