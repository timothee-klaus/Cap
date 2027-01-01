import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useGoogleSession } from '../../integrations/google/GoogleSessionProvider'
import { WorkspaceProvider, useWorkspace } from '../../app/WorkspaceProvider'
import { GoogleSyncProvider, useGoogleSync } from '../../integrations/google/GoogleSyncProvider'
import {
  accountWorkspaceKey,
  finishLegacyRecovery,
  inspectLegacyWorkspace,
} from '../../integrations/local/accounts'
import { downloadJson, STORAGE_KEY } from '../../integrations/local/storage'
import { LoginPage } from './LoginPage'
import { SyncPreview } from '../settings/SyncPreview'
import { Icon } from '../../shared/components/Icon'
import { ProfileAvatar } from '../../shared/components/ProfileAvatar'
import { PushProvider } from '../../integrations/push/PushProvider'

function WorkspaceEntry({ children }: { children: ReactNode }) {
  const session = useGoogleSession(),
    workspace = useWorkspace()
  const user = session.user!
  const [recovery] = useState(() => {
    try {
      return { state: inspectLegacyWorkspace(localStorage, user.sub), error: '' }
    } catch {
      return {
        state: null,
        error:
          'Des données de l’ancienne version sont illisibles. Leur fichier original est conservé.',
      }
    }
  })
  const [recovered, setRecovered] = useState(!recovery.state && !recovery.error)
  const [error, setError] = useState('')
  function recover(importData: boolean) {
    try {
      if (importData && recovery.state && !workspace.replace(recovery.state)) return
      finishLegacyRecovery(localStorage, user.sub)
      setRecovered(true)
    } catch {
      setError(
        'Le navigateur ne permet pas de conserver ce choix. Vérifie le stockage local puis réessaie.',
      )
    }
  }
  if (!recovered)
    return (
      <main className="login-page">
        <section className="login-panel account-start">
          <h1>Retrouver tes données</h1>
          <p>Tu es connecté avec {user.email}.</p>
          {recovery.state && (
            <p>
              L’ancienne version contient {recovery.state.projects.length} projet(s),{' '}
              {recovery.state.tasks.length} tâche(s) et {recovery.state.sessions.length} session(s)
              sur cet appareil. Tu peux les conserver dans ton compte.
            </p>
          )}
          {recovery.error && <p role="alert">{recovery.error}</p>}
          {error && <p role="alert">{error}</p>}
          {workspace.error && <p role="alert">{workspace.error}</p>}
          <div className="account-start-actions">
            {recovery.state && (
              <button className="button primary" onClick={() => recover(true)}>
                Conserver mes données
              </button>
            )}
            <button className="button secondary" onClick={() => recover(false)}>
              Commencer sans importer
            </button>
            <button
              className="text-button"
              onClick={() =>
                downloadJson(localStorage.getItem(STORAGE_KEY) ?? '{}', 'cap-ancienne-version.json')
              }
            >
              Télécharger les données de l’ancienne version
            </button>
            <button className="text-button" onClick={session.signOut}>
              Changer de compte
            </button>
          </div>
        </section>
      </main>
    )
  return <WorkspaceBootstrap>{children}</WorkspaceBootstrap>
}
function WorkspaceBootstrap({ children }: { children: ReactNode }) {
  const sync = useGoogleSync(),
    session = useGoogleSession(),
    workspace = useWorkspace()
  const started = useRef(false)
  useEffect(() => {
    if (!started.current) {
      started.current = true
      sync.openWorkspace()
    }
  }, [sync])
  if (sync.workspaceReady) return children
  return (
    <main className="login-page">
      <section
        className={`login-panel account-start account-opening ${sync.plan ? 'account-review' : ''}`}
        aria-labelledby="workspace-opening-heading"
      >
        <div className="login-brand-inline">
          <Icon name="compass" size={26} />
          <span>cap</span>
        </div>
        <h1 id="workspace-opening-heading">
          {sync.plan
            ? 'Retrouver ton travail'
            : sync.error
              ? 'Ton espace n’a pas pu s’ouvrir'
              : sync.availableWorkspaces.length > 1
                ? 'Choisir ton espace'
                : 'Ouverture de ton espace'}
        </h1>
        <div className="account-identity">
          <ProfileAvatar user={session.user} />
          <p className="account-email">{session.user?.email}</p>
        </div>
        {sync.busy && <p role="status">{sync.phase}</p>}
        {!sync.busy && !sync.error && sync.availableWorkspaces.length === 0 && !sync.plan && (
          <button className="button primary" onClick={() => sync.openWorkspace()}>
            Ouvrir mon espace
          </button>
        )}
        {sync.error && (
          <div className="account-error">
            <p className="account-error-message" role="alert">
              {sync.error}
            </p>
            <div className="account-error-actions">
              <button
                className="button primary"
                disabled={sync.busy}
                onClick={() => sync.openWorkspace()}
              >
                Réessayer
              </button>
              <button
                className="button secondary"
                disabled={sync.busy}
                onClick={sync.rediscoverWorkspace}
              >
                Rechercher mon espace
              </button>
              {!sync.connected && (
                <button
                  className="button primary"
                  disabled={sync.busy || !sync.ready}
                  onClick={sync.connect}
                >
                  Reconnecter Google
                </button>
              )}
            </div>
            <details className="account-recovery">
              <summary>Options de récupération</summary>
              <p>Tu peux télécharger les données présentes sur cet appareil pour les conserver.</p>
              <button
                className="button secondary"
                onClick={() =>
                  downloadJson(
                    localStorage.getItem(workspace.storageKey) ?? '{}',
                    'cap-raw-recovery.json',
                  )
                }
              >
                <Icon name="download" size={18} />
                Télécharger mes données locales
              </button>
            </details>
          </div>
        )}
        {!sync.busy && sync.availableWorkspaces.length > 1 && !sync.plan && (
          <div className="account-workspaces">
            {sync.availableWorkspaces.map((doc) => (
              <button
                key={doc.id}
                className="button secondary"
                onClick={() => sync.openWorkspace(doc)}
              >
                {doc.name}
                <Icon name="arrow" size={17} />
              </button>
            ))}
          </div>
        )}
        {sync.plan && (
          <SyncPreview
            plan={sync.plan}
            busy={sync.busy}
            onApply={sync.apply}
            onCancel={sync.continueLocal}
          />
        )}
        <div className="account-opening-footer">
          <button
            className="text-button account-signout"
            disabled={sync.busy}
            onClick={session.signOut}
          >
            Changer de compte
          </button>
        </div>
      </section>
    </main>
  )
}
export function AccountGate({ children }: { children: ReactNode }) {
  const { user } = useGoogleSession()
  const location = useLocation()
  if (!user)
    return location.pathname === '/login' ? (
      <LoginPage />
    ) : (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}${location.hash}` }}
      />
    )
  if (location.pathname === '/login') {
    const from = typeof location.state?.from === 'string' ? location.state.from : '/'
    return (
      <Navigate
        replace
        to={
          from.startsWith('/') && !from.startsWith('//') && !from.startsWith('/login') ? from : '/'
        }
      />
    )
  }
  return (
    <WorkspaceProvider key={user.sub} storageKey={accountWorkspaceKey(user.sub)}>
      <GoogleSyncProvider>
        <WorkspaceEntry>
          <PushProvider>{children}</PushProvider>
        </WorkspaceEntry>
      </GoogleSyncProvider>
    </WorkspaceProvider>
  )
}
