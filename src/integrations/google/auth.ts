export const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
export const GOOGLE_LOGIN_SCOPES = `openid email profile ${GOOGLE_SCOPE}`
type TokenResponse = {
  access_token?: string
  expires_in?: number | string
  scope?: string
  error?: string
}
type GoogleIdentity = {
  accounts: {
    oauth2: {
      initTokenClient(config: {
        client_id: string
        scope: string
        include_granted_scopes: boolean
        callback: (response: TokenResponse) => void
        error_callback: (error: { type: string }) => void
      }): { requestAccessToken(options: { prompt: string }): void }
      hasGrantedAllScopes(response: TokenResponse, scope: string): boolean
    }
  }
}
declare global {
  interface Window {
    google?: GoogleIdentity
  }
}
let loading: Promise<void> | null = null
export function loadGoogleIdentity(): Promise<void> {
  if (window.google?.accounts.oauth2) return Promise.resolve()
  if (loading) return loading
  loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    const timer = window.setTimeout(() => fail(), 15000)
    function fail() {
      window.clearTimeout(timer)
      script.remove()
      loading = null
      reject(
        new Error(
          'La connexion Google ne se charge pas. Vérifie ta connexion et les bloqueurs de scripts, puis réessaie.',
        ),
      )
    }
    script.onload = () => {
      window.clearTimeout(timer)
      if (window.google?.accounts.oauth2) resolve()
      else fail()
    }
    script.onerror = fail
    document.head.appendChild(script)
  })
  return loading
}

export function createGoogleAuth(onChange: (connected: boolean) => void) {
  let token: string | null = null
  let expiresAt = 0
  let expiryTimer: ReturnType<typeof setTimeout> | null = null
  let pending = false
  let generation = 0
  function disconnect() {
    generation++
    token = null
    expiresAt = 0
    if (expiryTimer !== null) clearTimeout(expiryTimer)
    expiryTimer = null
    onChange(false)
  }
  return {
    disconnect,
    getToken() {
      if (!token || Date.now() >= expiresAt) {
        disconnect()
        throw new Error(
          'Ta connexion Google a expiré. Reconnecte-toi pour synchroniser ; tes modifications locales sont conservées.',
        )
      }
      return token
    },
    authorize(clientId: string): Promise<void> {
      if (pending) return Promise.reject(new Error('Une connexion Google est déjà en cours.'))
      const oauth = window.google?.accounts.oauth2
      if (!oauth)
        return Promise.reject(new Error('Attends le chargement de Google, puis réessaie.'))
      pending = true
      const requestGeneration = generation
      return new Promise<void>((resolve, reject) => {
        function fail(message: string) {
          pending = false
          reject(new Error(message))
        }
        try {
          const client = oauth.initTokenClient({
            client_id: clientId,
            scope: GOOGLE_LOGIN_SCOPES,
            include_granted_scopes: false,
            callback(response) {
              if (requestGeneration !== generation) {
                fail('Connexion annulée.')
                return
              }
              if (
                response.error ||
                !response.access_token ||
                !oauth.hasGrantedAllScopes(response, GOOGLE_SCOPE)
              ) {
                fail(
                  'La connexion n’a pas été autorisée. Réessaie avec ton compte Google pour ouvrir Cap.',
                )
                return
              }
              const lifetime = Number(response.expires_in)
              if (!Number.isFinite(lifetime) || lifetime <= 30) {
                fail('Google a retourné une autorisation invalide. Reconnecte-toi.')
                return
              }
              token = response.access_token
              expiresAt = Date.now() + (lifetime - 30) * 1000
              if (expiryTimer !== null) clearTimeout(expiryTimer)
              expiryTimer = setTimeout(disconnect, expiresAt - Date.now())
              pending = false
              onChange(true)
              resolve()
            },
            error_callback(error) {
              fail(
                error.type === 'popup_closed'
                  ? 'La fenêtre Google a été fermée. Aucune donnée n’a été envoyée.'
                  : 'La fenêtre Google n’a pas pu s’ouvrir. Autorise les fenêtres de connexion puis réessaie.',
              )
            },
          })
          // Synchronous call from the user's click: avoids losing popup activation to an await.
          client.requestAccessToken({ prompt: 'select_account' })
        } catch {
          fail(
            'Impossible de démarrer la connexion Google. Vérifie le Client ID et l’origine autorisée.',
          )
        }
      })
    },
  }
}
