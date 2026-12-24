import { useEffect, useRef, useState } from 'react'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { stateSchema, type CapState } from '../../shared/model'
import { exportWorkspace, downloadJson } from '../../integrations/local/storage'
import { Modal } from '../../shared/components/Modal'
import { Icon } from '../../shared/components/Icon'
import { GoogleSyncPanel } from './GoogleSyncPanel'
export function SettingsPage() {
  const { state, replace, notify, storageKey } = useWorkspace()
  const [pending, setPending] = useState<CapState | null>(null)
  const [message, setMessage] = useState('')
  const [exported, setExported] = useState(false)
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
      <section className="panel settings-section">
        <h2>Copie locale et sauvegardes</h2>
        <p>
          Une copie de tes données reste dans ce navigateur. Si tu associes un document Google, tu
          peux la synchroniser à ta demande. Exporte aussi une sauvegarde régulièrement : effacer
          les données du navigateur supprime sa copie locale et sa configuration Google.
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
        </details>
      </section>
      <GoogleSyncPanel />
      {pending && (
        <Modal title="Remplacer l’espace actuel ?" onClose={() => setPending(null)}>
          <p>
            Cette action remplacera les projets, tâches et sessions de ce navigateur. Une sauvegarde
            est recommandée.
          </p>
          <p className="muted">
            Nouvel espace : {pending.projects.length} projet(s), {pending.tasks.length} tâche(s),{' '}
            {pending.sessions.length} session(s).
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
