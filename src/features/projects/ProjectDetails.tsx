import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { categories, projectStatuses, type Project, type Task } from '../../shared/model'
import { Icon } from '../../shared/components/Icon'
import { TaskRow } from '../tasks/TaskRow'
import { formatDuration, isPending, projectProgress, recentTasks, sessionDuration } from '../tracking/rules'
import { projectActivity } from './activity'
export function ProjectDetails({
  onTask,
  onProject,
}: {
  onTask: (task?: Task, projectId?: string) => void
  onProject: (project: Project) => void
}) {
  const { projectId } = useParams()
  const { state, completingIds } = useWorkspace()
  const [filter, setFilter] = useState('all')
  const project = state.projects.find((p) => p.id === projectId)
  if (!project)
    return (
      <div className="empty-state">
        <h1>Projet introuvable</h1>
        <Link to="/projects" className="button secondary">
          Revenir aux projets
        </Link>
      </div>
    )
  const tasks = recentTasks(state).filter((t) => t.projectId === project.id)
  const sessions = state.sessions.filter((s) => tasks.some((t) => t.id === s.taskId))
  const progress = projectProgress(project, state.tasks)
  const paused = tasks.filter((t) => ['paused', 'blocked'].includes(t.status))
  const events = projectActivity(state, project.id)
  const visible = tasks.filter(
    (t) =>
      filter === 'all' ||
      (filter === 'pending'
        ? isPending(t) || completingIds.has(t.id)
        : filter === 'resume'
          ? ['paused', 'blocked'].includes(t.status)
          : t.status === filter),
  )
  return (
    <>
      <Link to="/projects" className="project-back">
        <Icon name="arrow" size={16} />
        Tous les projets
      </Link>
      <div className="page-heading project-detail-heading">
        <div>
          <div className="detail-meta">
            <span>{categories[project.category]}</span>
            <span className={`status-badge ${project.status}`}>
              {projectStatuses[project.status]}
            </span>
          </div>
          <h1>{project.name}</h1>
          {project.goal && <p>{project.goal}</p>}
        </div>
        <button className="button secondary" onClick={() => onProject(project)}>
          <Icon name="edit" size={16} />
          Modifier le projet
        </button>
      </div>
      <section className="panel project-overview" aria-label="Avancement du projet">
        <div className="project-progress-summary">
          <span>Avancement des tâches</span>
          <strong>
            {progress.percent}
            <small>%</small>
          </strong>
          <div
            className="progress-line"
            role="progressbar"
            aria-label="Tâches terminées"
            aria-valuenow={progress.percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span style={{ width: `${progress.percent}%` }} />
          </div>
          <small>
            {progress.done} tâche(s) terminée(s) sur {progress.total}
          </small>
        </div>
        <dl>
          <div>
            <dt>À avancer</dt>
            <dd>{tasks.filter(isPending).length}</dd>
          </div>
          <div>
            <dt>En pause ou bloquées</dt>
            <dd>{paused.length}</dd>
          </div>
          <div>
            <dt>Temps investi</dt>
            <dd>{formatDuration(sessions.reduce((n, s) => n + sessionDuration(s), 0))}</dd>
          </div>
        </dl>
      </section>
      <div className="project-detail-layout">
        <div>
          <section className="panel project-task-list">
            <div className="section-heading">
              <h2>Les tâches du projet</h2>
              <button className="button primary" onClick={() => onTask(undefined, project.id)}>
                <Icon name="plus" size={16} />
                Ajouter une tâche
              </button>
            </div>
            <div className="task-tabs" role="group" aria-label="Afficher les tâches">
              <button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
                Toutes ({tasks.length})
              </button>
              <button aria-pressed={filter === 'pending'} onClick={() => setFilter('pending')}>
                À avancer
              </button>
              <button aria-pressed={filter === 'resume'} onClick={() => setFilter('resume')}>
                À reprendre ({paused.length})
              </button>
              <button aria-pressed={filter === 'done'} onClick={() => setFilter('done')}>
                Terminées
              </button>
            </div>
            <div className="tab-stage" key={filter}>
              {visible.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  onEdit={onTask}
                  willLeave={filter === 'pending'}
                />
              ))}
              {!visible.length && (
                <div className="empty-inline">
                  <p>
                    {tasks.length
                      ? 'Aucune tâche dans cette vue.'
                      : 'Ajoute la première action pour faire avancer ce projet.'}
                  </p>
                </div>
              )}
            </div>
          </section>
          <section className="panel project-journal" aria-label="Journal du projet">
            <div className="section-heading">
              <h2>Journal du projet</h2>
              <span className="muted">Sessions et résultats enregistrés</span>
            </div>
            <ol>
              {events.map((event) => (
                <li key={event.id}>
                  <span className={`journal-dot ${event.kind}`} aria-hidden="true" />
                  <div>
                    <time dateTime={event.at}>
                      {new Date(event.at).toLocaleString('fr', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                    <h3>{event.title}</h3>
                    <p>{event.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>
        <aside className="project-context">
          <section className="panel">
            <h2>La prochaine action</h2>
            <p>{project.nextAction || 'Choisir la première tâche à faire avancer.'}</p>
            {project.blocker && (
              <div className="project-blocker">
                <h3>Ce qui bloque</h3>
                <p>{project.blocker}</p>
              </div>
            )}
            <dl>
              <div>
                <dt>Priorité</dt>
                <dd>{['', 'Essentielle', 'Importante', 'Quand possible'][project.priority]}</dd>
              </div>
              <div>
                <dt>Échéance</dt>
                <dd>
                  {project.deadline
                    ? new Date(`${project.deadline}T12:00:00`).toLocaleDateString('fr')
                    : 'Aucune'}
                </dd>
              </div>
              <div>
                <dt>Dernière activité</dt>
                <dd>{new Date(project.lastActivityAt).toLocaleDateString('fr')}</dd>
              </div>
            </dl>
          </section>
          {project.description && (
            <section className="panel">
              <h2>Contexte du projet</h2>
              <p className="preserve-lines">{project.description}</p>
            </section>
          )}
        </aside>
      </div>
    </>
  )
}
