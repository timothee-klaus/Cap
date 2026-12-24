import { expect, test } from '@playwright/test'
import { mockGoogle, signIn } from './auth-helpers'
import { demoState } from '../src/integrations/local/demo'
test.beforeEach(async ({ page }) => {
  await mockGoogle(page, demoState())
})
test('explore project tasks, recover context, edit in steps and track completion', async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000)
  await page.goto('/projects')
  await signIn(page)
  await page.getByRole('link', { name: 'Carnet de lecture', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Carnet de lecture', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Les tâches du projet' })).toBeVisible()
  await page.getByRole('button', { name: /^Dessiner la vue bibliothèque/ }).click()
  const detail = page.getByRole('dialog')
  await expect(detail.getByText('Note de reprise')).toHaveCount(0)
  await expect(detail.getByText('Historique des interruptions (1)')).toBeVisible()
  await detail.getByRole('button', { name: 'Modifier', exact: true }).click()
  await page.getByLabel('Que veux-tu faire ?').fill('Dessiner les écrans de lecture')
  await page.getByRole('button', { name: 'Continuer', exact: true }).click()
  await page.getByLabel('Durée estimée (min)').fill('35')
  await page.screenshot({ path: `test-results/task-journey-${testInfo.project.name}.png` })
  await page.getByRole('button', { name: 'Retour', exact: true }).click()
  await expect(page.getByLabel('Que veux-tu faire ?')).toHaveValue('Dessiner les écrans de lecture')
  await page.getByRole('button', { name: 'Continuer', exact: true }).click()
  await expect(page.getByLabel('Durée estimée (min)')).toHaveValue('35')
  await page.getByRole('button', { name: 'Continuer', exact: true }).click()
  await page.getByLabel('Prochaine action').fill('Dessiner le premier écran vide')
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click()
  await expect(page.getByText('À la reprise : Dessiner le premier écran vide')).toHaveCount(0)
  await page
    .getByRole('button', { name: 'Reprendre Dessiner les écrans de lecture', exact: true })
    .click()
  const notice = page.getByRole('status', { name: 'Rappel de reprise' })
  await expect(notice).toContainText('Dessiner le premier écran vide')
  await page.getByRole('button', { name: 'Fermer le rappel de reprise' }).click()
  await expect(notice).toHaveCount(0)
  await page.getByRole('button', { name: 'Ajouter une tâche', exact: true }).click()
  await expect(
    page.getByRole('dialog').getByRole('combobox', { name: 'Projet', exact: true }),
  ).toHaveValue(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('cap.workspace.v1:google-test-user')!).projects.find(
          (p: { name: string }) => p.name === 'Carnet de lecture',
        ).id,
    ),
  )
  await page.getByLabel('Que veux-tu faire ?').fill('Écrire les tests de lecture')
  await page.getByRole('button', { name: 'Ajouter la tâche', exact: true }).click()
  await page
    .getByRole('button', { name: 'Terminer Écrire les tests de lecture', exact: true })
    .click()
  await expect(page.getByRole('progressbar', { name: 'Tâches terminées' })).toHaveAttribute(
    'aria-valuenow',
    '50',
  )
  await expect(
    page
      .getByRole('region', { name: 'Journal du projet' })
      .getByText('Tâche terminée', { exact: true }),
  ).toBeVisible()
  await page.reload()
  await signIn(page)
  await expect(page.getByRole('progressbar', { name: 'Tâches terminées' })).toHaveAttribute(
    'aria-valuenow',
    '50',
  )
  await expect(page.getByText('À la reprise : Dessiner le premier écran vide')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  await page.screenshot({ path: `test-results/project-detail-${testInfo.project.name}.png` })
})
