import { expect, test } from '@playwright/test'
import { mockGoogle, signIn } from './auth-helpers'
test.beforeEach(async ({ page }) => {
  await mockGoogle(page)
})
test('capture, interruption, reload, resume and completion', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Aujourd’hui', exact: true })).toBeVisible()
  await expect(page.getByText('Démonstration avec des projets fictifs')).toHaveCount(0)
  await page.screenshot({
    path: `test-results/dashboard-${testInfo.project.name}.png`,
    fullPage: true,
  })
  await page.getByRole('button', { name: 'Capture rapide' }).click()
  await page.getByLabel('Que veux-tu faire ?').fill('Écrire la première note')
  await page.getByRole('button', { name: 'Ajouter la tâche', exact: true }).click()
  await page.getByRole('navigation').getByRole('link', { name: 'Mes tâches' }).click()
  await page.getByRole('button', { name: 'Démarrer Écrire la première note', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Session actuelle' })).toBeVisible()
  await page.getByRole('button', { name: 'Interrompre', exact: true }).click()
  await page.getByLabel('Prochaine action concrète').fill('Relire le premier paragraphe')
  await page.getByRole('button', { name: 'Enregistrer et interrompre' }).click()
  await page.reload()
  await signIn(page)
  await expect(page.getByText('Session en pause', { exact: true })).toBeVisible()
  await expect(
    page
      .getByRole('region', { name: 'Session actuelle' })
      .getByText('Relire le premier paragraphe', { exact: true }),
  ).toHaveCount(0)
  await expect(page.getByRole('status', { name: 'Rappel de reprise' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Reprendre', exact: true }).click()
  await expect(page.getByText('Session en cours', { exact: true })).toBeVisible()
  const notice = page.getByRole('status', { name: 'Rappel de reprise' })
  await expect(notice).toContainText('Relire le premier paragraphe')
  await page.getByRole('button', { name: 'Fermer le rappel de reprise' }).click()
  await expect(notice).toHaveCount(0)
  await page.getByRole('button', { name: 'Terminer la session', exact: true }).click()
  await page.getByLabel('Résultat de la session').fill('Première note rédigée.')
  await page.getByLabel('La tâche est terminée').check()
  await page.getByRole('button', { name: 'Enregistrer la session', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Session actuelle' })).toHaveCount(0)
  await page.getByRole('navigation').getByRole('link', { name: 'Mon activité' }).click()
  await expect(page.getByText('Première note rédigée.')).toBeVisible()
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  )
  expect(overflow).toBe(false)
  expect(errors).toEqual([])
})
test('create a personal space and project, then restore a backup', async ({ page }) => {
  await page.goto('/settings')
  await signIn(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  await page.getByRole('navigation').getByRole('link', { name: 'Mes projets' }).click()
  await page.getByRole('button', { name: 'Nouveau projet', exact: true }).click()
  await page.getByLabel('Nom du projet').fill('Projet de test')
  await page.getByLabel('Objectif concret').fill('Une démo utilisable')
  await page.getByRole('button', { name: 'Enregistrer le projet' }).click()
  await expect(page.getByRole('heading', { name: 'Projet de test' })).toBeVisible()
  await page.reload()
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Projet de test' })).toBeVisible()
  await page.goto('/settings')
  await signIn(page)
  const backup = await page.evaluate(() =>
    localStorage.getItem('cap.workspace.v1:google-test-user')!,
  )
  await page.getByLabel('Importer une sauvegarde').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(backup),
  })
  await expect(page.getByRole('heading', { name: 'Remplacer l’espace actuel ?' })).toBeVisible()
  await page.getByRole('button', { name: 'Remplacer les données' }).click()
  await expect(page.getByRole('heading', { name: 'Compte et synchronisation' })).toBeVisible()
})
test('preserves corrupt storage and explains the recovery path', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('cap.workspace.v1:google-test-user', '{broken')
  })
  await page.goto('/')
  await signIn(page)
  await expect(page.getByRole('alert')).toContainText('stockage local est illisible')
  expect(await page.evaluate(() => localStorage.getItem('cap.workspace.v1:google-test-user'))).toBe(
    '{broken',
  )
})
