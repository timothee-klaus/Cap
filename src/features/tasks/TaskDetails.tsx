import { Link } from 'react-router-dom'
import { useState } from 'react'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { categories, taskStatuses, type Task } from '../../shared/model'
import { Modal } from '../../shared/components/Modal'
import { Icon } from '../../shared/components/Icon'
import { formatDuration, sessionDuration } from '../tracking/rules'
export function TaskDetails({
  id,
  onClose,
  onEdit,
}: {
  id: string
  onClose: () => void
  onEdit: (task: Task) => void
}) {
  const { state, dispatch } = useWorkspace()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const task = state.tasks.find((t) => t.id === id)
  if (!task) return null
  const project = state.projects.find((p) => p.id === task.projectId)
  const sessions = state.sessions.filter((s) => s.taskId === task.id)
  const open = state.sessions.find((s) => !s.endedAt)
  const running = open?.taskId === id && open.segments.some((p) => !p.end)
  const canStart = !['done', 'cancelled', 'blocked'].includes(task.status)
  if (confirmDelete)
    return (
      <Modal
        title="Supprimer cette tâche ?"
        onClose={() => setConfirmDelete(false)}
        className="task-delete-modal"
      >
        <p>
          <strong>{task.title}</strong> sera supprimée de Cap et du document Google lors de la
          synchronisation.
        </p>
        {sessions.length > 0 && (
          <p>
            Ses {sessions.length} session{sessions.length > 1 ? 's' : ''} de travail et leur
            historique seront également supprimés.
          </p>
        )}
        {open?.taskId === id && <p>La session ouverte sur cette tâche sera supprimée.</p>}
        {state.planningBlocks.some((block) => block.taskId === id) && (
          <p>
            Les créneaux associés seront conservés sans lien vers cette tâche. Ceux encore prévus
            seront annulés.
          </p>
        )}
        <div className="form-actions">
          <button className="button secondary" autoFocus onClick={() => setConfirmDelete(false)}>
            Annuler
          </button>
          <button
            className="button danger"
            onClick={() => {
              if (dispatch({ type: 'task.delete', id })) onClose()
            }}
          >
            <Icon name="trash" size={17} />
            Supprimer définitivement
          </button>
        </div>
      </Modal>
    )
  return (
    <Modal title={task.title} onClose={onClose} className="task-details-modal">
      <div className="detail-meta">
        <span className={`status-badge ${task.status}`}>{taskStatuses[task.status]}</span>
        <span>{categories[task.category]}</span>
        {project && (
          <Link to={`/projects/${project.id}`} onClick={onClose}>
            {project.name}
            <Icon name="arrow" size={15} />
          </Link>
        )}
      </div>
      {task.description && (
        <section className="detail-description">
          <h3>Contexte</h3>
          <p>{task.description}</p>
        </section>
      )}
      <dl className="task-facts">
        <div>
          <dt>Priorité</dt>
          <dd>{['', 'Essentielle', 'Importante', 'Quand possible'][task.priority]}</dd>
        </div>
        <div>
          <dt>Temps estimé</dt>
          <dd>{task.estimate} min</dd>
        </div>
        <div>
          <dt>Temps investi</dt>
          <dd>{formatDuration(sessions.reduce((n, s) => n + sessionDuration(s), 0))}</dd>
        </div>
        <div>
          <dt>Échéance</dt>
          <dd>
            {task.dueDate
              ? new Date(`${task.dueDate}T12:00:00`).toLocaleDateString('fr')
              : 'Aucune'}
          </dd>
        </div>
      </dl>
      {sessions.length > 0 && (
        <section className="detail-history">
          <h3>Dernières sessions</h3>
          {sessions
            .toReversed()
            .slice(0, 4)
            .map((s) => (
              <div key={s.id}>
                <span>
                  {new Date(s.startedAt).toLocaleDateString('fr')}
                  <small>{s.note || (s.endedAt ? 'Session terminée' : 'Session ouverte')}</small>
                </span>
                <strong>{formatDuration(sessionDuration(s))}</strong>
              </div>
            ))}
        </section>
      )}
      {task.interruptions.length > 0 && (
        <details className="detail-history">
          <summary>Historique des interruptions ({task.interruptions.length})</summary>
          {task.interruptions.toReversed().map((n, i) => (
            <div key={i}>
              <span>
                {n.nextAction}
                <small>
                  {new Date(n.at).toLocaleString('fr')} — {n.reason}
                </small>
              </span>
            </div>
          ))}
        </details>
      )}
      <div className="detail-actions">
        {task.status !== 'done' && task.status !== 'cancelled' && (
          <button
            className="button secondary"
            onClick={() => {
              if (dispatch({ type: 'task.status', id: task.id, status: 'done' })) onClose()
            }}
          >
            <Icon name="check" size={16} />
            Marquer terminée
          </button>
        )}
        {task.status === 'done' && (
          <button
            className="button secondary"
            onClick={() => dispatch({ type: 'task.status', id: task.id, status: 'todo' })}
          >
            <Icon name="arrow" size={16} />
            Rouvrir
          </button>
        )}
        <button className="button secondary" onClick={() => onEdit(task)}>
          <Icon name="edit" size={16} />
          Modifier
        </button>
        <button
          className="button secondary task-delete-button"
          aria-label="Supprimer la tâche"
          title="Supprimer la tâche"
          onClick={() => setConfirmDelete(true)}
        >
          <Icon name="trash" size={19} />
        </button>
        {canStart && (
          <button
            className="button primary"
            disabled={running}
            onClick={() => {
              if (dispatch({ type: 'session.start', taskId: id, sessionId: crypto.randomUUID() }))
                onClose()
            }}
          >
            <Icon name="play" size={16} />
            {running
              ? 'Session en cours'
              : task.status === 'paused'
                ? 'Reprendre la tâche'
                : 'Démarrer la session'}
          </button>
        )}
      </div>
    </Modal>
  )
}
