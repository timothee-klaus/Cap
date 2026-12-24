import { expect, test } from '@playwright/test'
import { mockGoogle, signIn, accountKey } from './auth-helpers'
import { demoState } from '../src/integrations/local/demo'
import { localDate } from '../src/features/tracking/rules'
import { shiftDay, formatDay } from '../src/features/calendar/dates'

test('browse real deadlines, open details, filter, navigate and capture on a selected date', async ({
  page,
}, testInfo) => {
  const today = localDate()
  const tomorrow = shiftDay(today, 1)
  const state = demoState()
  state.sessions = []
  state.projects.forEach((project) => {
    project.deadline = ''
  })
  state.tasks.forEach((task) => {
    task.dueDate = ''
    task.interruptions = []
    task.status = 'todo'
  })
  state.tasks[0].title = 'Livrer le dossier'
  state.tasks[0].dueDate = today
  state.tasks[1].title = 'Échéance terminée'
  state.tasks[1].dueDate = today
  state.tasks[1].status = 'done'
  state.tasks[1].completedAt = new Date().toISOString()
  state.tasks[2].title = 'Échéance en retard'
  state.tasks[2].dueDate = shiftDay(today, -2)
  state.projects[0].name = 'Lancement du projet'
  state.projects[0].deadline = tomorrow
  await mockGoogle(page, state)
  await page.goto('/calendar')
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Calendrier', exact: true })).toBeVisible()
  await expect(
    page.getByRole('complementary', { name: 'Échéances du jour sélectionné' }),
  ).toHaveCount(0)
  await page.screenshot({
    path: `test-results/calendar-full-${testInfo.project.name}.png`,
    fullPage: true,
    scale: 'css',
  })
  const detail = page.getByRole('complementary', { name: 'Échéances du jour sélectionné' })
  await page.getByRole('button', { name: new RegExp(`^${formatDay(today)},`) }).click()
  await expect(detail.getByText('Livrer le dossier', { exact: true })).toBeVisible()
  const panelBox = await detail.boundingBox(),
    calendarBox = await page.locator('.calendar-month').boundingBox()
  expect(panelBox!.height).toBeLessThanOrEqual(calendarBox!.height + 1)
  await expect(detail.getByText('Échéance terminée', { exact: true })).toHaveCount(0)
  await detail.getByRole('button', { name: /Livrer le dossier/ }).click()
  await expect(page.getByRole('dialog')).toContainText('Livrer le dossier')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Fermer/ })
    .click()
  await page.getByLabel('Inclure les éléments terminés').check()
  await page.getByRole('button', { name: new RegExp(`^${formatDay(today)},`) }).click()
  await expect(detail.getByText('Échéance terminée', { exact: true })).toBeVisible()
  await page
    .getByRole('group', { name: 'Types d’échéances' })
    .getByRole('button', { name: 'Projets', exact: true })
    .click()
  await page
    .getByRole('button', { name: `${formatDay(tomorrow)}, 1 échéance`, exact: true })
    .click()
  await expect(detail.getByText('Lancement du projet', { exact: true })).toBeVisible()
  await page
    .getByRole('group', { name: 'Types d’échéances' })
    .getByRole('button', { name: 'Tout', exact: true })
    .click()
  await page.getByRole('button', { name: 'Agenda', exact: true }).click()
  const agenda = page.getByLabel('Agenda du mois')
  await expect(agenda.getByRole('button', { name: /^Projet Lancement du projet/ })).toBeVisible()
  await page.getByRole('button', { name: 'Mois', exact: true }).click()
  await page.getByRole('button', { name: 'Mois suivant', exact: true }).click()
  await page.getByRole('button', { name: 'Aujourd’hui', exact: true }).click()
  const todayButton = page.getByRole('button', { name: new RegExp(`^${formatDay(today)},`) })
  await todayButton.focus()
  await todayButton.press('ArrowRight')
  await expect(
    page.getByRole('button', { name: new RegExp(`^${formatDay(tomorrow)},`) }),
  ).toBeFocused()
  await page.getByRole('button', { name: new RegExp(`^${formatDay(tomorrow)},`) }).press('Enter')
  await page.screenshot({
    path: `test-results/calendar-${testInfo.project.name}.png`,
    fullPage: true,
    scale: 'css',
  })
  await page.getByRole('button', { name: 'Nouvelle tâche', exact: true }).click()
  await page.getByLabel('Que veux-tu faire ?').fill('Préparer le prochain rendez-vous')
  await page.getByRole('button', { name: 'Ajouter la tâche', exact: true }).click()
  await page.getByRole('button', { name: new RegExp(`^${formatDay(tomorrow)},`) }).click()
  await expect(detail.getByText('Préparer le prochain rendez-vous', { exact: true })).toBeVisible()
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), accountKey)
  expect(
    saved.tasks.find((task: { title: string }) => task.title === 'Préparer le prochain rendez-vous')
      .dueDate,
  ).toBe(tomorrow)
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
})
