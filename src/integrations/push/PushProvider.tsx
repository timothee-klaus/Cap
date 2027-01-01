import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { useGoogleSession } from '../google/GoogleSessionProvider'
import { useGoogleSync } from '../google/GoogleSyncProvider'
import {
  useReminderAcknowledgements,
  useReminderPreferences,
} from '../../features/tracking/reminderStorage'
import { buildPushJobs } from './schedule'
import {
  backgroundPushSupported,
  browserSubscription,
  getPushConfiguration,
  pushSettingsKey,
  readPushDevice,
  revokePushForAccount,
  sendPushSnapshot,
  subscriptionData,
  writePushDevice,
} from './client'

type PushState = {
  enabled: boolean
  busy: boolean
  error: string
  lastSaved: number | null
  activate: () => Promise<void>
  deactivate: () => Promise<void>
}
const Context = createContext<PushState | null>(null)
function subscribe(callback: () => void) {
  window.addEventListener('cap-push-changed', callback)
  window.addEventListener('storage', callback)
  return () => {
    window.removeEventListener('cap-push-changed', callback)
    window.removeEventListener('storage', callback)
  }
}
export function PushProvider({ children }: { children: ReactNode }) {
  const workspace = useWorkspace(),
    google = useGoogleSession(),
    sync = useGoogleSync()
  const { preferences } = useReminderPreferences(workspace.storageKey)
  const { acknowledged } = useReminderAcknowledgements(workspace.storageKey)
  const raw = useSyncExternalStore(subscribe, () => {
    try {
      return localStorage.getItem(pushSettingsKey(workspace.storageKey)) ?? ''
    } catch {
      return ''
    }
  })
  const device = readPushDevice(workspace.storageKey)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [lastSaved, setLastSaved] = useState<number | null>(null)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const update = () => setRetry((value) => value + 1)
    window.addEventListener('online', update)
    window.addEventListener('focus', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('focus', update)
    }
  }, [])
  async function upload(deviceId: string, subscription: PushSubscription, signal?: AbortSignal) {
    const state = workspace.getSnapshot()
    await sendPushSnapshot(
      deviceId,
      google.getToken,
      state.revision,
      subscriptionData(subscription),
      buildPushJobs(state, preferences, acknowledged),
      signal,
    )
    setLastSaved(Date.now())
    setError('')
  }
  const updateSnapshot = useEffectEvent(async (signal: AbortSignal) => {
    const current = readPushDevice(workspace.storageKey)
    if (!current?.enabled) return
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      const subscription = await registration?.pushManager.getSubscription()
      if (!subscription)
        throw new Error('Réactive les notifications pour cet appareil : l’abonnement a expiré.')
      await upload(current.deviceId, subscription, signal)
    } catch (failure) {
      if (!signal.aborted)
        setError(
          failure instanceof Error ? failure.message : 'Les rappels n’ont pas pu être actualisés.',
        )
    }
  })
  const receiptKey = JSON.stringify(acknowledged),
    preferenceKey = JSON.stringify(preferences)
  useEffect(() => {
    if (
      !device?.enabled ||
      !sync.workspaceReady ||
      sync.plan ||
      !google.tokenConnected ||
      !navigator.onLine
    )
      return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void updateSnapshot(controller.signal)
    }, 700)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [
    workspace.state.revision,
    raw,
    receiptKey,
    preferenceKey,
    retry,
    sync.workspaceReady,
    sync.plan,
    google.tokenConnected,
    device?.enabled,
  ])
  async function activate() {
    setBusy(true)
    setError('')
    let provisional: PushSubscription | undefined
    try {
      if (!backgroundPushSupported())
        throw new Error(
          'Ce navigateur ne propose pas les notifications hors app. Sur iPhone, ajoute d’abord Cap à l’écran d’accueil et ouvre-le depuis son icône.',
        )
      // Ask within the user gesture; do not wait for a network round trip first.
      const permission = await Notification.requestPermission()
      if (permission !== 'granted')
        throw new Error('Autorise les notifications de Cap dans les réglages du navigateur.')
      const config = await getPushConfiguration()
      const subscription = await browserSubscription(config.publicKey)
      provisional = subscription
      const deviceId = device?.deviceId ?? crypto.randomUUID()
      writePushDevice(workspace.storageKey, { deviceId, enabled: false })
      await upload(deviceId, subscription)
      writePushDevice(workspace.storageKey, { deviceId, enabled: true })
    } catch (failure) {
      if (provisional && !device?.enabled) await provisional.unsubscribe().catch(() => false)
      setError(failure instanceof Error ? failure.message : 'Activation impossible.')
    } finally {
      setBusy(false)
    }
  }
  async function deactivate() {
    setBusy(true)
    setError('')
    try {
      await revokePushForAccount(workspace.storageKey, google.getToken)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Désactivation incomplète.')
    } finally {
      setBusy(false)
    }
  }
  const connectionError =
    device?.enabled && !google.tokenConnected
      ? 'Reconnecte Google pour transmettre les changements de rappels.'
      : device?.enabled && !navigator.onLine
        ? 'Sans connexion : les nouveaux rappels ne sont pas encore transmis.'
        : ''
  return (
    <Context.Provider
      value={{
        enabled: !!device?.enabled,
        busy,
        error: error || connectionError,
        lastSaved,
        activate,
        deactivate,
      }}
    >
      {children}
    </Context.Provider>
  )
}
// eslint-disable-next-line react-refresh/only-export-components
export function usePush() {
  const value = useContext(Context)
  if (!value) throw new Error('PushProvider is required')
  return value
}
