import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createGoogleAuth, loadGoogleIdentity } from './auth'
import { clientIdSchema, GOOGLE_CONFIG_KEY } from './config'
import { readGoogleUser, type GoogleUser } from './identity'
import { revokePushForAccount } from '../push/client'

function deploymentClientId() {
  const configured = clientIdSchema.safeParse(import.meta.env.VITE_GOOGLE_CLIENT_ID)
  if (configured.success) return configured.data
  // Migration only: keep a public client ID previously entered in the old Settings UI.
  try {
    const saved = JSON.parse(localStorage.getItem(GOOGLE_CONFIG_KEY) ?? '{}')
    const legacy = clientIdSchema.safeParse(saved.clientId)
    return legacy.success ? legacy.data : ''
  } catch {
    return ''
  }
}
type Session = {
  user: GoogleUser | null
  clientId: string
  ready: boolean
  loading: boolean
  error: string
  online: boolean
  tokenConnected: boolean
  signIn: () => Promise<boolean>
  signOut: () => void
  retry: () => void
  getToken: () => string
  invalidateToken: () => void
}
const Context = createContext<Session | null>(null)
export function GoogleSessionProvider({ children }: { children: ReactNode }) {
  const [clientId] = useState(deploymentClientId)
  const [user, setUser] = useState<GoogleUser | null>(null)
  const [ready, setReady] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [online, setOnline] = useState(navigator.onLine)
  const [attempt, setAttempt] = useState(0)
  const [tokenConnected, setTokenConnected] = useState(false)
  const [auth] = useState(() => createGoogleAuth(setTokenConnected))
  const busy = useRef(false),
    epoch = useRef(0)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  useEffect(() => {
    if (!clientId) return
    let active = true
    loadGoogleIdentity()
      .then(() => {
        if (active) setReady(true)
      })
      .catch(() => {
        if (active) setError('Google ne se charge pas. Vérifie ta connexion puis réessaie.')
      })
    return () => {
      active = false
    }
  }, [clientId, attempt])
  useEffect(
    () => () => {
      epoch.current++
      auth.disconnect()
    },
    [auth],
  )
  function signOut() {
    if (user)
      void revokePushForAccount(`cap.workspace.v1:${user.sub}`, auth.getToken).catch(() => {
        /* Browser unsubscription also invalidates the remote endpoint. */
      })
    epoch.current++
    auth.disconnect()
    setUser(null)
    setError('')
  }
  async function signIn() {
    if (busy.current || !ready || !clientId || !navigator.onLine) return false
    busy.current = true
    setLoading(true)
    setError('')
    const currentEpoch = epoch.current
    let previousToken = ''
    try { previousToken = auth.getToken() } catch { /* No previous connected account. */ }
    try {
      await auth.authorize(clientId)
      const profile = await readGoogleUser(auth.getToken)
      if (epoch.current !== currentEpoch) return false
      if (user && user.sub !== profile.sub) {
        await revokePushForAccount(`cap.workspace.v1:${user.sub}`, () => previousToken)
        if (epoch.current !== currentEpoch) return false
      }
      setUser(profile)
      return true
    } catch {
      auth.disconnect()
      setError(
        'La connexion Google n’a pas abouti. Tu peux réessayer ; tes données sont conservées.',
      )
      return false
    } finally {
      busy.current = false
      setLoading(false)
    }
  }
  return (
    <Context.Provider
      value={{
        user,
        clientId,
        ready,
        loading,
        error,
        online,
        tokenConnected,
        signIn,
        signOut,
        retry: () => {
          setError('')
          setAttempt((n) => n + 1)
        },
        getToken: auth.getToken,
        invalidateToken: auth.disconnect,
      }}
    >
      {children}
    </Context.Provider>
  )
}
// eslint-disable-next-line react-refresh/only-export-components
export function useGoogleSession() {
  const value = useContext(Context)
  if (!value) throw new Error('GoogleSessionProvider is required')
  return value
}
