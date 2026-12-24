import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { useGoogleSession } from './GoogleSessionProvider'
import { createSheetsApi, type RemoteSnapshot } from './api'
import {
  accountGoogleConfigKey,
  defaultGoogleConfig,
  readGoogleConfig,
  saveGoogleConfig,
  type GoogleConfig,
  type GoogleDocument,
} from './config'
import { applySync, assertLocalUnchanged, prepareSync, type SyncPlan } from './sync'
import { sameWorkspace, type ConflictChoices } from './merge'
import { findOwnedWorkspaces } from './open'
import { synchronizeAutomatically } from './automatic'

type GoogleSync = {
  config: GoogleConfig
  connected: boolean
  ready: boolean
  busy: boolean
  phase: string
  error: string
  dirty: boolean
  online: boolean
  plan: SyncPlan | null
  workspaceReady: boolean
  availableWorkspaces: GoogleDocument[]
  connect: () => void
  disconnect: () => void
  preview: (document?: GoogleDocument) => void
  apply: (choices: ConflictChoices) => void
  cancelPreview: () => void
  continueLocal: () => void
  openWorkspace: (document?: GoogleDocument) => void
  rediscoverWorkspace: () => void
  createDocument: () => void
}
const Context = createContext<GoogleSync | null>(null)
export function GoogleSyncProvider({ children }: { children: ReactNode }) {
  const session = useGoogleSession(),
    workspace = useWorkspace()
  const workspaceRef = useRef(workspace)
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [])
  useEffect(() => {
    workspaceRef.current = workspace
  }, [workspace])
  const storageKey = accountGoogleConfigKey(session.user!.sub)
  const [loaded] = useState(() => {
    try {
      const previous = readGoogleConfig(localStorage, storageKey)
      return {
        config:
          previous.clientId === session.clientId
            ? previous
            : { ...defaultGoogleConfig(), clientId: session.clientId },
        error: '',
      }
    } catch {
      return {
        config: { ...defaultGoogleConfig(), clientId: session.clientId },
        error:
          'L’association de cet appareil doit être réparée. Recherche ton espace dans Google ; tes données locales sont conservées.',
      }
    }
  })
  const [config, setConfig] = useState(loaded.config),
    configRef = useRef(config)
  const blockedConfig = useRef(!!loaded.error)
  // eslint-disable-next-line react-hooks/refs -- createSheetsApi stores this callback; it reads the ref only when making a later HTTP request.
  const [api] = useState(() =>
    createSheetsApi(() => {
      if (!active.current) throw new Error('Compte déconnecté.')
      return session.getToken()
    }, session.invalidateToken),
  )
  const [error, setError] = useState(loaded.error),
    [phase, setPhase] = useState('')
  const [plan, setPlan] = useState<SyncPlan | null>(null)
  const [workspaceReady, setWorkspaceReady] = useState(false)
  const [availableWorkspaces, setAvailableWorkspaces] = useState<GoogleDocument[]>([])
  const [failures, setFailures] = useState(0)
  const [retry, setRetry] = useState(0)
  const [needsMigration, setNeedsMigration] = useState(false)
  const busyRef = useRef(false),
    creationAttempted = useRef(false)
  function persist(next: GoogleConfig) {
    if (!active.current) throw new Error('Compte déconnecté.')
    saveGoogleConfig(localStorage, next, storageKey)
    configRef.current = next
    setConfig(next)
  }
  async function run(label: string, action: () => Promise<void>) {
    if (busyRef.current) return
    if (!navigator.onLine) {
      setError(
        'Tu es hors connexion. Tes données restent sur cet appareil. Réessaie quand la connexion revient.',
      )
      return
    }
    busyRef.current = true
    setPhase(label)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Ton espace n’a pas pu être ouvert. Tes données sont conservées.',
      )
    } finally {
      busyRef.current = false
      setPhase('')
    }
  }
  function remember(remote: RemoteSnapshot) {
    setNeedsMigration(remote.schemaVersion === 1)
    persist({
      ...configRef.current,
      document: remote.document,
      base: remote.state,
      lastSyncedAt: new Date().toISOString(),
    })
  }
  async function create() {
    const local = workspaceRef.current.getSnapshot()
    if (local.mode !== 'personal')
      throw new Error('Cet espace doit être importé dans ton compte avant de l’envoyer à Google.')
    creationAttempted.current = true
    const document = await api.create(local, 'Cap — espace personnel')
    persist({ ...configRef.current, document, base: null, lastSyncedAt: null })
    const verified = await api.read(document.id)
    if (!sameWorkspace(local, verified.state))
      throw new Error(
        'La création a été reçue, mais sa vérification a échoué. Recherche cet espace dans Google avant de recommencer.',
      )
    remember(verified)
    setWorkspaceReady(true)
    setPlan(null)
  }
  async function open(target?: GoogleDocument, rediscover = false) {
    if (blockedConfig.current && !rediscover) throw new Error(loaded.error)
    if (rediscover) {
      persist({ ...defaultGoogleConfig(), clientId: session.clientId })
      blockedConfig.current = false
    }
    const chosen = target ?? configRef.current.document
    let remote: RemoteSnapshot | undefined
    if (chosen) remote = await api.read(chosen.id)
    else {
      const matches = await findOwnedWorkspaces(api)
      setAvailableWorkspaces(matches.map((item) => item.document))
      if (matches.length > 1) return
      remote = matches[0]
    }
    if (!remote) {
      if (creationAttempted.current)
        throw new Error(
          'Une création a déjà été tentée. Recherche de nouveau l’espace pour éviter de créer un doublon après une coupure de réseau.',
        )
      await create()
      return
    }
    const local = workspaceRef.current.getSnapshot()
    const base =
      configRef.current.document?.id === remote.document.id ? configRef.current.base : null
    if (remote.state.mode !== 'personal')
      throw new Error('Ce document ne contient pas un espace personnel compatible.')
    const hasLocalData = !!(
      local.projects.length ||
      local.tasks.length ||
      local.sessions.length ||
      local.planningBlocks.length
    )
    if (hasLocalData && !base) {
      persist({ ...configRef.current, document: remote.document, base: null, lastSyncedAt: null })
      setPlan(await prepareSync(api, configRef.current, local, remote.document))
      return
    }
    if (
      base &&
      localStorage.getItem(workspaceRef.current.storageKey) !== null &&
      !sameWorkspace(local, base)
    ) {
      // Pending local edits are merged by automatic synchronization after opening.
      persist({ ...configRef.current, document: remote.document })
      setWorkspaceReady(true)
      return
    }
    assertLocalUnchanged(workspaceRef.current.getSnapshot(), local)
    if (
      !sameWorkspace(local, remote.state) &&
      !workspaceRef.current.replaceFromSync(remote.state, local.revision)
    )
      throw new Error(
        'L’espace Google est disponible, mais sa copie locale n’a pas pu être conservée.',
      )
    remember(remote)
    setWorkspaceReady(true)
  }
  const dirty = !!config.base && !sameWorkspace(workspace.state, config.base)
  const autoSync = useEffectEvent(async () => {
    await run('Synchronisation…', async () => {
      try {
        const result = await synchronizeAutomatically(
          api,
          configRef.current,
          () => {
            if (!active.current) throw new Error('Compte déconnecté.')
            return workspaceRef.current.getSnapshot()
          },
          (next, revision) =>
            active.current && workspaceRef.current.replaceFromSync(next, revision),
        )
        if (!active.current) return
        setFailures(0)
        if (result.kind === 'retry') {
          setRetry((n) => n + 1)
          return
        }
        if (result.kind === 'review') {
          setPlan(result.plan)
          workspaceRef.current.notify({
            message: 'Des modifications demandent ton choix dans les réglages.',
            icon: 'flag',
            tone: 'warning',
          })
          return
        }
        remember(result.remote)
      } catch (err) {
        if (active.current) setFailures((n) => n + 1)
        throw err
      }
    })
  })
  useEffect(() => {
    if (
      !workspaceReady ||
      !config.document ||
      !config.base ||
      !session.tokenConnected ||
      !session.online ||
      session.loading ||
      phase ||
      plan
    )
      return
    const delay = failures
      ? Math.min(60000, 2000 * 2 ** Math.min(failures, 5))
      : dirty || needsMigration
        ? 1000
        : 30000
    const timer = window.setTimeout(() => {
      void autoSync()
    }, delay)
    return () => window.clearTimeout(timer)
  }, [
    workspaceReady,
    config.document,
    config.base,
    session.tokenConnected,
    session.online,
    session.loading,
    phase,
    plan,
    dirty,
    workspace.state.revision,
    failures,
    retry,
    needsMigration,
  ])
  return (
    <Context.Provider
      value={{
        config,
        connected: session.tokenConnected,
        ready: session.ready,
        busy: !!phase || session.loading,
        phase,
        error,
        dirty,
        online: session.online,
        plan,
        workspaceReady,
        availableWorkspaces,
        connect: () => {
          void run('Reconnexion Google…', async () => {
            if (!(await session.signIn())) throw new Error('La reconnexion Google n’a pas abouti.')
          })
        },
        disconnect: session.signOut,
        openWorkspace: (target) => {
          void run('Ouverture de ton espace…', () => open(target))
        },
        rediscoverWorkspace: () => {
          void run('Recherche de ton espace…', () => open(undefined, true))
        },
        createDocument: () => {
          void run('Création de ton espace…', create)
        },
        preview: (document) => {
          void run('Comparaison de tes modifications…', async () => {
            setPlan(null)
            const target = document ?? configRef.current.document
            if (!target) throw new Error('Aucun espace n’est associé à ce compte.')
            setPlan(
              await prepareSync(api, configRef.current, workspaceRef.current.getSnapshot(), target),
            )
          })
        },
        apply: (choices) => {
          void run('Synchronisation de ton espace…', async () => {
            if (!plan) return
            const verified = await applySync(
              api,
              plan,
              choices,
              () => workspaceRef.current.getSnapshot(),
              (state, revision) => workspaceRef.current.replaceFromSync(state, revision),
            )
            remember(verified)
            setPlan(null)
            setWorkspaceReady(true)
            workspaceRef.current.notify({
              message: 'Ton espace est synchronisé',
              icon: 'check',
              tone: 'success',
            })
          })
        },
        cancelPreview: () => {
          if (!busyRef.current) setPlan(null)
        },
        continueLocal: () => {
          if (!busyRef.current) {
            setPlan(null)
            setWorkspaceReady(true)
          }
        },
      }}
    >
      {children}
    </Context.Provider>
  )
}
// eslint-disable-next-line react-refresh/only-export-components
export function useGoogleSync() {
  const value = useContext(Context)
  if (!value) throw new Error('GoogleSyncProvider is required')
  return value
}
