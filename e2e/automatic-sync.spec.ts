import { expect, test } from '@playwright/test'
import { mockGoogle, signIn, accountKey } from './auth-helpers'

test('automatically saves, queues offline changes and propagates a confirmed deletion', async ({
  page,
}) => {
  test.setTimeout(60000)
  const cloud = await mockGoogle(page)
  await page.goto('/tasks')
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Mes tâches', exact: true })).toBeVisible()
  async function add(title: string) {
    await page.getByRole('button', { name: 'Capture rapide' }).click()
    await page.getByLabel('Que veux-tu faire ?').fill(title)
    await page.getByRole('button', { name: 'Ajouter la tâche', exact: true }).click()
  }
  await add('Création en ligne')
  await expect.poll(() => cloud.tables.Tasks?.length).toBe(2)
  const writes = cloud.writes
  await page.context().setOffline(true)
  await add('Création hors ligne')
  await page.waitForTimeout(1500)
  expect(cloud.writes).toBe(writes)
  expect(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).tasks.length, accountKey),
  ).toBe(2)
  await page.context().setOffline(false)
  await expect.poll(() => cloud.tables.Tasks.length).toBe(3)
  await page.getByRole('button', { name: /^Création en ligne/ }).click()
  await page.getByRole('button', { name: 'Supprimer la tâche', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Supprimer cette tâche ?' })).toBeVisible()
  await page.getByRole('button', { name: 'Annuler', exact: true }).click()
  expect(cloud.tables.Tasks.length).toBe(3)
  await page.getByRole('button', { name: 'Supprimer la tâche', exact: true }).click()
  await page.getByRole('button', { name: 'Supprimer définitivement', exact: true }).click()
  await expect.poll(() => cloud.tables.Tasks.length).toBe(2)
  const column = cloud.tables.Tasks[0].indexOf('title')
  expect(cloud.tables.Tasks[1][column]).toBe('Création hors ligne')
  await page.reload()
  await signIn(page)
  await expect(page.getByRole('button', { name: /^Création hors ligne/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Création en ligne/ })).toHaveCount(0)
  // A missing browser cache is not a request to delete every remote record.
  await page.evaluate((key) => localStorage.removeItem(key), accountKey)
  await page.reload()
  await signIn(page)
  await expect(page.getByRole('button', { name: /^Création hors ligne/ })).toBeVisible()
  expect(cloud.tables.Tasks.length).toBe(2)
})
