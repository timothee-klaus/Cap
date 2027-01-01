import { useEffect, useRef, useState } from 'react'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { stateSchema, type CapState } from '../../shared/model'
import { exportWorkspace, downloadJson, migrationBackupKey } from '../../integrations/local/storage'
import { Modal } from '../../shared/components/Modal'
import { Icon } from '../../shared/components/Icon'
import { GoogleSyncPanel } from './GoogleSyncPanel'
import { ReminderSettings } from './ReminderSettings'
export function SettingsPage() {
  const { state, replace, notify, storageKey } = useWorkspace()
  const [pending, setPending] = useState<CapState | null>(null)
  const [message, setMessage] = useState('')
  const [exported, setExported] = useState(false)
  const [hasMigrationBackup] = useState(() => {
    try {
      return localStorage.getItem(migrationBackupKey(storageKey)) !== null
    } catch {
      return false
    }
  })
  const exportTimer = useRef<number | null>(null)
  useEffect(() => {
    return () => {
      if (exportTimer.current !== null) window.clearTimeout(exportTimer.current)
    }
  }, [])
  async function importFile(file?: File) {
    if (!file) return
    if (file.size > 10 * 1024 * 1024) {
      setMessage('Le fichier dépasse la limite de 10 Mo.')
      return
    }
    try {
      setPending({ ...stateSchema.parse(JSON.parse(await file.text())), mode: 'personal' })
      setMessage('')
    } catch {
      setMessage(
        'Ce fichier n’est pas une sauvegarde Cap valide. Les données actuelles sont conservées.',
      )
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="date-line">Un espace à toi</p>
          <h1>Réglages & données</h1>
          <p>Conserver la maîtrise de ton organisation.</p>
        </div>
      </div>
      <ReminderSettings />
      <section className="panel settings-section">
        <h2>Copie locale et sauvegardes</h2>
        <p>
          Une copie de tes données reste dans ce navigateur et se synchronise automatiquement avec
          Google quand la connexion est disponible. Exporte aussi une sauvegarde régulièrement :
          effacer les données du navigateur supprime sa copie locale et sa configuration Google.
        </p>
        <div className="settings-actions">
          <button
            className="button primary"
            onClick={() => {
              exportWorkspace(state)
              setExported(true)
              notify({ message: 'Sauvegarde téléchargée', icon: 'check', tone: 'success' })
              if (exportTimer.current !== null) window.clearTimeout(exportTimer.current)
              exportTimer.current = window.setTimeout(() => setExported(false), 2200)
            }}
          >
            <Icon
              key={exported ? 'done' : 'download'}
              name={exported ? 'check' : 'download'}
              size={17}
              animate={exported ? 'draw' : undefined}
            />
            {exported ? 'Sauvegarde exportée' : 'Exporter mes données'}
          </button>
          <label className="button secondary import-button">
            Importer une sauvegarde
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                void importFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
        </div>
        {message && (
          <p role="alert" className="warning-text">
            {message}
          </p>
        )}
        <details>
          <summary>Récupérer les données brutes en cas d’erreur</summary>
          <p>
            Le fichier brut préserve le contenu du stockage, même si sa structure n’est plus valide.
            Il peut servir à une récupération manuelle.
          </p>
          <button
            className="button secondary"
            onClick={() => {
              try {
                downloadJson(localStorage.getItem(storageKey) ?? '{}', 'cap-raw-recovery.json')
              } catch {
                setMessage(
                  'Le navigateur bloque l’accès au stockage. Autorise le stockage local pour récupérer les données.',
                )
              }
            }}
          >
            Exporter le stockage brut
          </button>
          {hasMigrationBackup && (
            <div className="settings-actions">
              <button
                className="button secondary"
                onClick={() => {
                  try {
                    const raw = localStorage.getItem(migrationBackupKey(storageKey))
                    if (raw) downloadJson(raw, 'cap-v1-avant-migration.json')
                  } catch {
                    setMessage('La sauvegarde v1 ne peut pas être lue dans ce navigateur.')
                  }
                }}
              >
                Télécharger la sauvegarde avant migration v2
              </button>
            </div>
          )}
        </details>
      </section>
      <GoogleSyncPanel />
      {pending && (
        <Modal title="Remplacer l’espace actuel ?" onClose={() => setPending(null)}>
          <p>
            Cette action remplacera les projets, tâches, sessions et créneaux de ce navigateur. Une
            sauvegarde est recommandée.
          </p>
          <p className="muted">
            Nouvel espace : {pending.projects.length} projet(s), {pending.tasks.length} tâche(s),{' '}
            {pending.sessions.length} session(s), {pending.planningBlocks.length} créneau(x).
          </p>
          <div className="form-actions">
            <button className="button secondary" onClick={() => exportWorkspace(state)}>
              Exporter d’abord
            </button>
            <button
              className="button primary"
              onClick={() => {
                if (replace(pending)) setPending(null)
              }}
            >
              Remplacer les données
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
