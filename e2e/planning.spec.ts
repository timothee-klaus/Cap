import { expect, test, type Page } from '@playwright/test'
import { mockGoogle, signIn, accountKey } from './auth-helpers'
import { demoState } from '../src/integrations/local/demo'
import { localDate } from '../src/features/tracking/rules'
import { shiftDay } from '../src/features/calendar/dates'

test('keeps the dashboard compact and supports mobile planning, reordering and flexible work', async ({
  page,
}, testInfo) => {
  test.setTimeout(90000)
  const today = localDate(),
    tomorrow = shiftDay(today, 1),
    now = new Date().toISOString()
  const initial = demoState()
  initial.sessions = []
  initial.tasks.forEach((task) => {
    task.dueDate = shiftDay(today, 10)
    task.description = 'La description ne contient pas d’horaires.'
  })
  initial.tasks[0].status = 'todo'
  initial.tasks[2].status = 'paused'
  const sourceId = crypto.randomUUID()
  initial.planningBlocks = [
    {
      id: sourceId,
      createdAt: now,
      updatedAt: now,
      title: 'Ancien créneau interrompu',
      kind: 'work',
      taskId: initial.tasks[2].id,
      planningDate: today,
      startTime: '08:00',
      durationMinutes: 25,
      status: 'interrupted',
    },
  ]
  const cloud = await mockGoogle(page, initial)
  await page.goto('/')
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Planning du jour', exact: true })).toBeVisible()
  expect((await page.locator('.planning-preview').boundingBox())!.height).toBeLessThan(190)
  await expect(page.locator('.planning-backlog')).toHaveCount(0)
  await page.screenshot({
    path: `test-results/dashboard-planning-compact-${testInfo.project.name}.png`,
    fullPage: true,
    scale: 'css',
  })
  await page.getByRole('navigation').getByRole('link', { name: 'Planning', exact: true }).click()
  const planner = page.getByRole('region', { name: 'Ma journée', exact: true })
  await expect(planner.locator('.planning-backlog')).not.toHaveAttribute('open', '')
  await planner.getByText('Tâches flexibles', { exact: true }).click()
  const taskRow = planner
    .locator('.planning-backlog li')
    .filter({ hasText: initial.tasks[0].title })
  await taskRow.getByRole('button', { name: 'Prévoir un créneau', exact: true }).click()
  let dialog = page.getByRole('dialog')
  await dialog.getByLabel('Titre du créneau').fill('Concentration du matin')
  await dialog.getByLabel('Date de planification').fill(today)
  await dialog.getByLabel('Heure de début').fill('09:00')
  await dialog.getByLabel('Durée du créneau (min)').fill('45')
  await dialog.getByRole('button', { name: 'Enregistrer le créneau', exact: true }).click()
  await expect(planner.getByRole('list', { name: 'Créneaux de la journée' })).toContainText(
    'Concentration du matin',
  )
  await planner.getByRole('button', { name: 'Ajouter un créneau', exact: true }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('Type de créneau').selectOption('break')
  await dialog.getByLabel('Titre du créneau').fill('Pause du matin')
  await dialog.getByLabel('Heure de début').fill('09:30')
  await dialog.getByLabel('Durée du créneau (min)').fill('15')
  await dialog.getByRole('button', { name: 'Enregistrer le créneau', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('chevauchent')
  await dialog.getByLabel('Heure de début').fill('09:45')
  await dialog.getByRole('button', { name: 'Enregistrer le créneau', exact: true }).click()
  async function independent(kind: string, title: string, start: string, duration: string) {
    await planner.getByRole('button', { name: 'Ajouter un créneau', exact: true }).click()
    const form = page.getByRole('dialog')
    await form.getByLabel('Type de créneau').selectOption(kind)
    await form.getByLabel('Titre du créneau').fill(title)
    await form.getByLabel('Heure de début').fill(start)
    await form.getByLabel('Durée du créneau (min)').fill(duration)
    await form.getByRole('button', { name: 'Enregistrer le créneau', exact: true }).click()
  }
  await independent('leisure', 'Lecture libre', '11:00', '30')
  await independent('commitment', 'Rendez-vous indépendant', '12:00', '45')
  await planner
    .getByRole('button', { name: 'Monter le créneau Pause du matin', exact: true })
    .click()
  let saved = await readState(page)
  expect(
    saved.planningBlocks.find((block: { title: string }) => block.title === 'Pause du matin')
      .startTime,
  ).toBe('09:00')
  expect(
    saved.planningBlocks.find(
      (block: { title: string }) => block.title === 'Concentration du matin',
    ).startTime,
  ).toBe('09:15')
  if (testInfo.project.name === 'desktop') {
    await planner
      .locator('.planning-slot')
      .filter({ hasText: 'Lecture libre' })
      .dragTo(planner.locator('.planning-slot').filter({ hasText: 'Concentration du matin' }), {
        targetPosition: { x: 30, y: 10 },
      })
    saved = await readState(page)
    expect(
      saved.planningBlocks.find((block: { title: string }) => block.title === 'Lecture libre')
        .startTime,
    ).toBe('09:15')
  }
  await planner
    .getByRole('button', { name: 'Modifier le créneau Rendez-vous indépendant', exact: true })
    .click()
  await page.getByRole('dialog').getByLabel('Date de planification').fill(tomorrow)
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Enregistrer le créneau', exact: true })
    .click()
  await planner.getByLabel('Date du planning').fill(tomorrow)
  await expect(planner.getByRole('list', { name: 'Créneaux de la journée' })).toContainText(
    'Rendez-vous indépendant',
  )
  const paused = planner.locator('.planning-backlog li').filter({ hasText: initial.tasks[2].title })
  await paused.getByRole('button', { name: 'Replanifier', exact: true }).click()
  await page.getByRole('dialog').getByLabel('Titre du créneau').fill('Reprise prévue')
  await page.getByRole('dialog').getByLabel('Heure de début').fill('08:00')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Enregistrer la replanification', exact: true })
    .click()
  saved = await readState(page)
  expect(saved.version).toBe(2)
  expect(saved.planningBlocks.find((block: { id: string }) => block.id === sourceId).status).toBe(
    'interrupted',
  )
  expect(
    saved.planningBlocks.find((block: { title: string }) => block.title === 'Reprise prévue')
      .planningDate,
  ).toBe(tomorrow)
  expect(saved.tasks.map((task: { dueDate: string }) => task.dueDate)).toEqual(
    initial.tasks.map((task) => task.dueDate),
  )
  expect(saved.tasks.map((task: { description: string }) => task.description)).toEqual(
    initial.tasks.map((task) => task.description),
  )
  await expect.poll(() => cloud.tables.PlanningBlocks?.length).toBe(7)
  const flexible = planner
    .locator('.planning-backlog li')
    .filter({ hasText: initial.tasks[1].title })
  await flexible
    .getByRole('button', { name: `Démarrer librement ${initial.tasks[1].title}`, exact: true })
    .click()
  await expect(page.getByRole('region', { name: 'Session actuelle' })).toBeVisible()
  expect(
    (await readState(page)).planningBlocks.some(
      (block: { taskId: string | null }) => block.taskId === initial.tasks[1].id,
    ),
  ).toBe(false)
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: `test-results/planning-${testInfo.project.name}.png`,
    fullPage: true,
    scale: 'css',
  })
  await page.reload()
  await signIn(page)
  expect((await readState(page)).planningBlocks.length).toBe(6)
})

test('upgrades a real v1-shaped Sheets workspace with four preserved backups and no duplicate migration', async ({
  page,
}) => {
  const state = { ...demoState(), mode: 'personal' as const }
  const cloud = await mockGoogle(page)
  cloud.setLegacyRemote(state)
  const oldTasks = structuredClone(cloud.tables.Tasks)
  await page.goto('/')
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Aujourd’hui', exact: true })).toBeVisible()
  await expect.poll(() => cloud.tables.Metadata[2][1]).toBe('2')
  expect(cloud.tables.PlanningBlocks).toHaveLength(1)
  const backups = cloud.tabNames.filter((name) => name.startsWith('Cap v1 '))
  expect(backups).toHaveLength(4)
  expect(cloud.tables[backups.find((name) => name.startsWith('Cap v1 Tasks '))!]).toEqual(oldTasks)
  const saved = await readState(page)
  expect(saved.version).toBe(2)
  expect(saved.planningBlocks).toEqual([])
  expect(saved.tasks).toEqual(state.tasks)
  await page.reload()
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Aujourd’hui', exact: true })).toBeVisible()
  expect(cloud.tabNames.filter((name) => name.startsWith('Cap v1 '))).toHaveLength(4)
})
async function readState(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), accountKey)
}
