import { useState } from 'react'
import {
  collections,
  canonical,
  changedRecords,
  type Conflict,
  type ConflictChoices,
} from '../../integrations/google/merge'
import { resolvePlan, type SyncPlan } from '../../integrations/google/sync'
import type { CapState } from '../../shared/model'

const labels = {
  projects: 'Projets',
  tasks: 'Tâches',
  sessions: 'Sessions',
  planningBlocks: 'Créneaux',
}
const fieldLabels: Record<string, string> = {
  title: 'Titre',
  name: 'Nom',
  description: 'Description',
  status: 'Statut',
  nextAction: 'Prochaine action',
  priority: 'Priorité',
  estimate: 'Durée estimée',
  dueDate: 'Échéance',
  deadline: 'Échéance',
  projectId: 'Projet associé',
  category: 'Catégorie',
  focus: 'Concentration',
  offline: 'Réalisable hors connexion',
  interruptions: 'Interruptions',
  segments: 'Périodes de travail',
  updatedAt: 'Dernière modification',
  createdAt: 'Création',
  completedAt: 'Fin de la tâche',
  note: 'Résultat',
  goal: 'Objectif',
  blocker: 'Blocage',
  lastActivityAt: 'Dernière activité',
  startedAt: 'Début',
  endedAt: 'Fin',
  taskId: 'Tâche associée',
  planningDate: 'Date de planification',
  startTime: 'Heure de début',
  durationMinutes: 'Durée du créneau',
  kind: 'Type de créneau',
}
function formatValue(value: unknown) {
  if (value === undefined || value === null || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non'
  return typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value)
}
function ConflictChoice({
  conflict,
  value,
  onChange,
  disabled,
}: {
  conflict: Conflict
  value?: string
  onChange: (choice: 'local' | 'remote') => void
  disabled: boolean
}) {
  const fields = [
    ...new Set([...Object.keys(conflict.local ?? {}), ...Object.keys(conflict.remote ?? {})]),
  ].filter(
    (key) =>
      key !== 'id' &&
      canonical((conflict.local as unknown as Record<string, unknown> | undefined)?.[key]) !==
        canonical((conflict.remote as unknown as Record<string, unknown> | undefined)?.[key]),
  )
  return (
    <fieldset className="sync-conflict" disabled={disabled}>
      <legend>{conflict.label}</legend>
      <p>
        Deux versions diffèrent ou leur combinaison crée un conflit d’horaires ou de références.
        Choisis les versions à conserver.
      </p>
      <div className="sync-version-choices">
        {(['local', 'remote'] as const).map((choice) => (
          <label key={choice}>
            <input
              type="radio"
              name={conflict.key}
              checked={value === choice}
              onChange={() => onChange(choice)}
            />
            {choice === 'local' ? 'Version de cet appareil' : 'Version Google'}
            {!conflict[choice] && <small>Enregistrement supprimé</small>}
          </label>
        ))}
      </div>
      <details>
        <summary>Comparer les champs modifiés</summary>
        <div className="sync-field-comparison">
          <strong>Champ</strong>
          <strong>Cet appareil</strong>
          <strong>Google</strong>
          {fields.map((key) => (
            <div className="sync-field-row" key={key}>
              <span>{fieldLabels[key] ?? key}</span>
              <pre>
                {formatValue(
                  (conflict.local as unknown as Record<string, unknown> | undefined)?.[key],
                )}
              </pre>
              <pre>
                {formatValue(
                  (conflict.remote as unknown as Record<string, unknown> | undefined)?.[key],
                )}
              </pre>
            </div>
          ))}
        </div>
      </details>
    </fieldset>
  )
}
function Changes({ before, after, title }: { before: CapState; after: CapState; title: string }) {
  const changes = collections.flatMap((key) => {
    const old = new Map(before[key].map((row) => [row.id, row]))
    const next = new Map(after[key].map((row) => [row.id, row]))
    return [...new Set([...old.keys(), ...next.keys()])]
      .filter((id) => canonical(old.get(id)) !== canonical(next.get(id)))
      .map((id) => {
        const item = next.get(id) ?? old.get(id)!
        return {
          id: `${key}:${id}`,
          label:
            'name' in item
              ? item.name
              : 'title' in item
                ? item.title
                : `Session du ${new Date(item.startedAt).toLocaleDateString('fr')}`,
          action: !next.has(id) ? 'Supprimer' : !old.has(id) ? 'Ajouter' : 'Modifier',
        }
      })
  })
  return (
    <details className="sync-changes">
      <summary>
        {title} ({changes.length})
      </summary>
      {changes.length ? (
        <ul>
          {changes.slice(0, 25).map((change) => (
            <li key={change.id}>
              <span>{change.action}</span>
              {change.label}
            </li>
          ))}
          {changes.length > 25 && <li>Et {changes.length - 25} autres changements.</li>}
        </ul>
      ) : (
        <p>Aucun changement de ce côté.</p>
      )}
    </details>
  )
}
export function SyncPreview({
  plan,
  busy,
  onApply,
  onCancel,
}: {
  plan: SyncPlan
  busy: boolean
  onApply: (choices: ConflictChoices) => void
  onCancel: () => void
}) {
  const [choices, setChoices] = useState<ConflictChoices>({})
  const ready = plan.conflicts.every((conflict) => choices[conflict.key])
  let state = plan.state,
    validation = ''
  if (ready) {
    try {
      state = resolvePlan(plan, choices)
    } catch (err) {
      validation = err instanceof Error ? err.message : 'Fusion impossible.'
    }
  }
  return (
    <section className="sync-preview" aria-labelledby="sync-preview-heading">
      <h3 id="sync-preview-heading">Vérifier les changements</h3>
      <p>
        Document : <strong>{plan.remote.document.name}</strong>. Rien n’est envoyé avant ta
        confirmation.
      </p>
      {plan.local.mode === 'demo' && (
        <p>
          Les exemples de démonstration seront remplacés par cet espace personnel. Ils ne seront pas
          envoyés à Google.
        </p>
      )}
      <div className="sync-table-scroll">
        <table>
          <caption>Nombre d’enregistrements avant et après la synchronisation</caption>
          <thead>
            <tr>
              <th>Contenu</th>
              <th>Cet appareil</th>
              <th>Google</th>
              <th>Après fusion</th>
            </tr>
          </thead>
          <tbody>
            {collections.map((key) => (
              <tr key={key}>
                <th>{labels[key]}</th>
                <td>{plan.local[key].length}</td>
                <td>{plan.remote.state[key].length}</td>
                <td>{state[key].length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {plan.conflicts.length > 0 && (
        <div className="sync-conflicts">
          <h4>{plan.conflicts.length} conflit(s) à résoudre</h4>
          {plan.conflicts.map((conflict) => (
            <ConflictChoice
              key={conflict.key}
              conflict={conflict}
              value={choices[conflict.key]}
              disabled={busy}
              onChange={(choice) => setChoices((prev) => ({ ...prev, [conflict.key]: choice }))}
            />
          ))}
        </div>
      )}
      {ready && !validation && (
        <>
          <Changes title="Changements sur cet appareil" before={plan.local} after={state} />
          <Changes title="Changements dans Google" before={plan.remote.state} after={state} />
          <p className="muted">
            {changedRecords(plan.remote.state, state) === 0
              ? 'Le document Google n’a pas besoin d’être modifié.'
              : 'Les cinq onglets Cap seront mis à jour ensemble.'}{' '}
            Les autres onglets restent conservés.
          </p>
        </>
      )}
      {validation && (
        <p role="alert" className="warning-text">
          {validation}
        </p>
      )}
      <div className="settings-actions">
        <button className="button secondary" disabled={busy} onClick={onCancel}>
          Annuler
        </button>
        <button
          className="button primary"
          disabled={busy || !ready || !!validation}
          onClick={() => onApply(choices)}
        >
          {plan.local.mode === 'demo' ? 'Importer cet espace' : 'Confirmer la synchronisation'}
        </button>
      </div>
    </section>
  )
}
