import type { PushJob, PushSubscriptionData } from '../../shared/push-contract'

export const pushSettingsKey = (storageKey: string) => `${storageKey}:push`
export type PushDevice = { enabled: boolean; deviceId: string }
export function readPushDevice(storageKey: string): PushDevice | null {
  try {
    const value = JSON.parse(localStorage.getItem(pushSettingsKey(storageKey)) ?? 'null')
    return value && typeof value.enabled === 'boolean' && typeof value.deviceId === 'string'
      ? value
      : null
  } catch {
    return null
  }
}
export function writePushDevice(storageKey: string, value: PushDevice) {
  localStorage.setItem(pushSettingsKey(storageKey), JSON.stringify(value))
  window.dispatchEvent(new Event('cap-push-changed'))
}
export function backgroundPushSupported() {
  return (
    window.isSecureContext &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  )
}
async function responseJson(response: Response) {
  if (response.status === 401)
    throw new Error('Reconnecte ton compte Google pour actualiser les notifications.')
  if (response.status === 409)
    throw new Error(
      'Un autre onglet a actualisé les rappels. Recharge Cap pour reprendre la mise à jour.',
    )
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json'))
    throw new Error('Le service de notifications hors app n’est pas encore disponible.')
  return response.json()
}
export async function getPushConfiguration() {
  const value = await responseJson(await fetch('/api/push', { signal: AbortSignal.timeout(15000) }))
  if (!value.enabled || typeof value.publicKey !== 'string')
    throw new Error('Les notifications hors app ne sont pas encore configurées pour Cap.')
  return value as { publicKey: string }
}
export async function browserSubscription(publicKey: string) {
  await navigator.serviceWorker.register('/notifications-sw.js')
  const registration = await navigator.serviceWorker.ready
  const existing = await registration.pushManager.getSubscription()
  const keyBytes = Uint8Array.from(
    atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')),
    (character) => character.charCodeAt(0),
  )
  if (existing) {
    // A fresh opt-in must never reuse another account's origin-wide subscription.
    await existing.unsubscribe()
  }
  return registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes,
  })
}
export function subscriptionData(subscription: PushSubscription): PushSubscriptionData {
  const data = subscription.toJSON()
  if (!data.endpoint || !data.keys?.p256dh || !data.keys.auth)
    throw new Error('L’abonnement de cet appareil est incomplet.')
  return { endpoint: data.endpoint, keys: { p256dh: data.keys.p256dh, auth: data.keys.auth } }
}
export async function sendPushSnapshot(
  deviceId: string,
  getToken: () => string,
  revision: number,
  subscription: PushSubscriptionData,
  jobs: PushJob[],
  signal?: AbortSignal,
) {
  const token = getToken()
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const current = await responseJson(
    await fetch(`/api/push?deviceId=${encodeURIComponent(deviceId)}`, { headers, signal }),
  )
  const result = await responseJson(
    await fetch('/api/push', {
      method: 'POST',
      headers,
      body: JSON.stringify({ deviceId, version: current.version, revision, subscription, jobs }),
      signal,
    }),
  )
  if (!Number.isInteger(result.version))
    throw new Error('Le serveur n’a pas confirmé la mise à jour des rappels.')
}
export async function revokePushForAccount(storageKey: string, getToken: () => string) {
  const device = readPushDevice(storageKey)
  if (!device) return
  // Capture authorization before logout invalidates the in-memory Google token.
  let token = ''
  try {
    token = getToken()
  } catch {
    /* Unsubscribe the browser even after token expiry. */
  }
  let storageFailed = false
  try {
    writePushDevice(storageKey, { ...device, enabled: false })
  } catch {
    storageFailed = true
  }
  const remote = token
    ? fetch('/api/push', {
        method: 'POST',
        keepalive: true,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remove', deviceId: device.deviceId }),
      }).catch(() => null)
    : Promise.resolve(null)
  const registration = await navigator.serviceWorker?.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  await subscription?.unsubscribe()
  const response = await remote
  if (storageFailed)
    throw new Error(
      'Les notifications sont désabonnées, mais le navigateur ne peut pas enregistrer ce changement.',
    )
  if (token && (!response || !response.ok))
    throw new Error(
      'L’abonnement local est désactivé. La suppression côté serveur n’a pas été confirmée.',
    )
}
