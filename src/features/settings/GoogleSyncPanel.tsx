import { useGoogleSession } from '../../integrations/google/GoogleSessionProvider'
import { useGoogleSync } from '../../integrations/google/GoogleSyncProvider'
import { SyncPreview } from './SyncPreview'
import { ProfileAvatar } from '../../shared/components/ProfileAvatar'

export function GoogleSyncPanel() {
  const session = useGoogleSession()
  const sync = useGoogleSync()
  return (
    <section
      id="google-sync"
      className="panel settings-section google-sync-panel"
      aria-labelledby="google-heading"
    >
      <h2 id="google-heading">Compte et synchronisation</h2>
      <div className="account-profile">
        <ProfileAvatar user={session.user} />
        <div>
          <strong>{session.user?.name ?? 'Ton compte Google'}</strong>
          <p>{session.user?.email}</p>
        </div>
      </div>
      {sync.config.document && (
        <div className="google-document">
          <a
            href={`https://docs.google.com/spreadsheets/d/${sync.config.document.id}/edit`}
            target="_blank"
            rel="noreferrer"
          >
            Ouvrir mon document Google Sheets
          </a>
          <p>
            {sync.dirty
              ? 'Des modifications sont à synchroniser.'
              : 'Ta copie locale est à jour avec la dernière synchronisation.'}
          </p>
          {sync.config.lastSyncedAt && (
            <p>Dernière vérification : {new Date(sync.config.lastSyncedAt).toLocaleString('fr')}</p>
          )}
        </div>
      )}
      <p>
        Les modifications sont enregistrées automatiquement dans Google Sheets. Hors connexion,
        elles restent sur cet appareil et seront envoyées au retour du réseau.
      </p>
      {sync.plan && (
        <p role="status">
          Des modifications demandent ton choix avant de poursuivre la synchronisation.
        </p>
      )}
      <div className="settings-actions">
        {sync.connected ? (
          <button
            className="button primary"
            disabled={sync.busy || !sync.online}
            onClick={() => sync.preview()}
          >
            Synchroniser
          </button>
        ) : (
          <button
            className="button primary"
            disabled={sync.busy || !sync.ready || !sync.online}
            onClick={sync.connect}
          >
            Reconnecter Google
          </button>
        )}
        <button className="button secondary" disabled={sync.busy} onClick={session.signOut}>
          Se déconnecter
        </button>
      </div>
      {sync.phase && <p role="status">{sync.phase}</p>}
      {sync.error && <p role="alert">{sync.error}</p>}
      {sync.plan && (
        <SyncPreview
          key={`${sync.plan.remote.document.id}:${sync.plan.remote.revision}:${sync.plan.local.revision}`}
          plan={sync.plan}
          busy={sync.busy}
          onApply={sync.apply}
          onCancel={sync.cancelPreview}
        />
      )}
    </section>
  )
}
