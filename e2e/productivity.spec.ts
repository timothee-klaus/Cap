import { expect, test } from '@playwright/test'
import { accountKey, mockGoogle, signIn } from './auth-helpers'
import { demoState } from '../src/integrations/local/demo'

test('resumes recent work, pauses without a note, switches projects and corrects forgotten time', async ({
  page,
}, testInfo) => {
  const initial = demoState()
  initial.tasks.forEach((t) => {
    t.status = 'todo'
    t.interruptions = []
    t.nextAction = ''
    t.dueDate = ''
  })
  initial.projects.forEach((p, index) => {
    p.lastActivityAt = `2026-12-${20 - index}T09:00:00.000Z`
  })
  const target = initial.tasks[1]
  const project = initial.projects.find((p) => p.id === target.projectId)!
  const cloud = await mockGoogle(page, initial)
  await page.clock.install({ time: new Date('2026-12-31T09:00:00Z') })
  await page.goto('/tasks')
  await signIn(page)
  await page.getByRole('button', { name: `Démarrer ${target.title}`, exact: true }).click()
  await page.clock.fastForward('00:03:00')
  await page.getByRole('button', { name: 'Interrompre', exact: true }).click()
  await expect(page.getByLabel('Prochaine action concrète')).not.toHaveAttribute('required', '')
  await page.getByRole('button', { name: 'Enregistrer et interrompre' }).click()
  await expect(page.getByRole('region', { name: 'Session actuelle' })).toContainText(
    'Session en pause',
  )
  await page.getByRole('navigation').getByRole('link', { name: 'Aujourd’hui', exact: true }).click()
  const focus = page.locator('.focus-card')
  await expect(focus).toContainText(target.title)
  await expect(focus).toContainText('Reprendre là où tu en étais')
  await expect(page.locator('.project-mini h3').first()).toHaveText(project.name)
  await page.getByRole('navigation').getByRole('link', { name: 'Mes projets', exact: true }).click()
  await expect(page.locator('.project-card h2').first()).toHaveText(project.name)
  await page.getByRole('navigation').getByRole('link', { name: 'Mes tâches', exact: true }).click()
  await expect(page.locator('.task-row').first()).toContainText(target.title)
  // A paused session no longer locks all other work.
  await page
    .getByRole('button', { name: `Démarrer ${initial.tasks[0].title}`, exact: true })
    .click()
  await expect(page.getByRole('region', { name: 'Session actuelle' })).toContainText(
    initial.tasks[0].title,
  )
  await page.clock.fastForward('00:26:00')
  await page.getByRole('navigation').getByRole('link', { name: 'Aujourd’hui', exact: true }).click()
  const currentSession = page.getByRole('region', { name: 'Session actuelle' })
  await expect(currentSession).toHaveCount(1)
  await expect(page.locator('.session-panel')).toHaveCount(0)
  await expect(page.locator('.productivity-reminder')).toHaveCount(0)
  await expect(
    currentSession.getByRole('button', { name: initial.tasks[0].title, exact: true }),
  ).toHaveCount(1)
  const reminder = page.getByRole('region', { name: 'Rappel de Cap' })
  await expect(reminder).toContainText('Tu travailles toujours sur cette tâche ?')
  await expect(currentSession.getByRole('region', { name: 'Rappel de Cap' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Aujourd’hui', exact: true })).toBeInViewport()
  await page.screenshot({
    path: `test-results/session-reminder-${testInfo.project.name}.png`,
    fullPage: true,
  })
  await reminder.getByRole('button', { name: 'Je continue', exact: true }).click()
  await expect(reminder).toHaveCount(0)
  await page.clock.fastForward('00:26:00')
  await expect(reminder).toBeVisible()
  await currentSession.getByRole('button', { name: 'Corriger le temps', exact: true }).click()
  await page.getByLabel('Temps réellement travaillé (minutes)').fill('15')
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Corriger le temps', exact: true })
    .click()
  await expect(reminder).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Session actuelle' })).toContainText('00:15:00')
  await expect(page.getByRole('region', { name: 'Session actuelle' })).toContainText(
    'Session en pause',
  )
  await page.clock.fastForward('00:00:03')
  await expect
    .poll(() =>
      cloud.tables.Sessions?.some((row) => row.some((cell) => cell.includes('Temps corrigé'))),
    )
    .toBe(true)
  await page.reload()
  await signIn(page)
  await expect(page.getByRole('region', { name: 'Session actuelle' })).toContainText('00:15:00')
  await page.getByRole('button', { name: 'Reprendre', exact: true }).click()
  await expect(page.getByRole('status', { name: 'Rappel de reprise' })).toHaveCount(0)
  await page.clock.fastForward('00:02:00')
  await expect(page.getByRole('region', { name: 'Session actuelle' })).toContainText('00:17:')
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), accountKey)
  expect(saved.sessions).toHaveLength(2)
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
})

test('keeps in-app reminders working and explains an unconfigured background service', async ({
  page,
}) => {
  const state = demoState()
  state.tasks.forEach((t) => {
    t.dueDate = ''
  })
  const now = new Date()
  now.setHours(10, 0, 0, 0)
  state.planningBlocks = [
    {
      id: crypto.randomUUID(),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      title: 'Pause de lecture',
      kind: 'leisure',
      taskId: null,
      planningDate: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
      startTime: '10:05',
      durationMinutes: 25,
      status: 'planned',
    },
  ]
  await mockGoogle(page, state)
  await page.route('**/api/push', (route) => route.fulfill({ json: { enabled: false } }))
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' })
    Notification.requestPermission = async () => 'granted'
  })
  await page.clock.install({ time: now })
  await page.goto('/settings')
  await signIn(page)
  await page
    .getByRole('button', { name: 'Activer les notifications hors app', exact: true })
    .click()
  await expect(page.getByRole('alert')).toContainText('pas encore configurées')
  await expect(
    page.getByRole('button', { name: 'Activer les notifications hors app', exact: true }),
  ).toBeEnabled()
  await page.getByLabel('Fréquence du rappel de session').selectOption('15')
  await page.clock.fastForward('00:05:05')
  const reminder = page.getByRole('region', { name: 'Rappel de Cap' })
  await expect(reminder).toContainText('Pause de lecture')
  await reminder.getByRole('button', { name: 'C’est noté' }).click()
  await expect(reminder).toHaveCount(0)
  await page.reload()
  await signIn(page)
  await expect(reminder).toHaveCount(0)
  await expect(page.getByLabel('Fréquence du rappel de session')).toHaveValue('15')
})
