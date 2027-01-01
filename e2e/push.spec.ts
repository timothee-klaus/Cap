import { expect, test } from '@playwright/test'
import { mockGoogle, signIn } from './auth-helpers'
import { demoState } from '../src/integrations/local/demo'

test('subscribes a real service worker, uploads and cancels scheduled work, and unsubscribes on logout', async ({
  page,
}) => {
  const state = demoState()
  state.tasks.forEach((t) => {
    t.status = 'todo'
    t.interruptions = []
    t.nextAction = ''
  })
  await mockGoogle(page, state)
  const snapshots: { version: number; jobs: { title: string; body: string; dueAt: number }[] }[] =
    []
  let version = 0,
    removed = false
  await page.route('**/api/push**', async (route) => {
    const request = route.request()
    if (request.method() === 'GET')
      return route.fulfill({
        json: request.url().includes('deviceId=')
          ? { version }
          : { enabled: true, publicKey: 'B'.repeat(87) },
      })
    const body = request.postDataJSON()
    expect(request.headers().authorization).toBe('Bearer e2e-only-token')
    if (body.action === 'remove') {
      removed = true
      return route.fulfill({ json: { removed: true } })
    }
    expect(body.version).toBe(version)
    snapshots.push(body)
    return route.fulfill({ json: { version: ++version } })
  })
  // Only browser push-service enrollment is mocked. Worker registration is real.
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' })
    Notification.requestPermission = async () => 'granted'
    const subscription = () => ({
      options: {
        applicationServerKey: Uint8Array.from(atob('B'.repeat(87)), (c) => c.charCodeAt(0)).buffer,
      },
      toJSON: () => ({
        endpoint: 'https://fcm.googleapis.com/fcm/send/test-only',
        keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
      }),
      unsubscribe: async () => {
        localStorage.removeItem('test-push-enrolled')
        return true
      },
    })
    PushManager.prototype.subscribe = async () => {
      localStorage.setItem('test-push-enrolled', 'true')
      return subscription() as unknown as PushSubscription
    }
    PushManager.prototype.getSubscription = async () =>
      localStorage.getItem('test-push-enrolled')
        ? (subscription() as unknown as PushSubscription)
        : null
  })
  await page.goto('/settings')
  await signIn(page)
  await page.getByRole('button', { name: 'Activer les notifications hors app' }).click()
  await expect(
    page.getByRole('button', { name: 'Désactiver les notifications hors app' }),
  ).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  expect(
    await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active),
  ).toBe(true)
  await page.getByRole('navigation').getByRole('link', { name: 'Mes tâches', exact: true }).click()
  await page.getByRole('button', { name: `Démarrer ${state.tasks[0].title}`, exact: true }).click()
  await expect
    .poll(() => snapshots.at(-1)?.jobs.some((job) => job.body === state.tasks[0].title))
    .toBe(true)
  expect(
    snapshots.at(-1)!.jobs.find((job) => job.body === state.tasks[0].title)!.dueAt,
  ).toBeGreaterThan(Date.now())
  await page.getByRole('button', { name: 'Interrompre', exact: true }).click()
  await page.getByRole('button', { name: 'Enregistrer et interrompre' }).click()
  await expect
    .poll(() => snapshots.at(-1)?.jobs.some((job) => job.body === state.tasks[0].title))
    .toBe(false)
  await page.goto('/settings')
  await signIn(page)
  await expect(
    page.getByRole('button', { name: 'Désactiver les notifications hors app' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Se déconnecter', exact: true }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/push-settings-logout.png' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  )
  if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches))
    await page.getByRole('button', { name: 'Se déconnecter', exact: true }).tap()
  else await page.getByRole('button', { name: 'Se déconnecter', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Se connecter à Cap' })).toBeVisible()
  await expect.poll(() => removed).toBe(true)
  expect(await page.evaluate(() => localStorage.getItem('test-push-enrolled'))).toBeNull()
})
