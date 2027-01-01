import { Link } from 'react-router-dom'
import { useState } from 'react'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { Icon } from '../../shared/components/Icon'
import type { Project, Task } from '../../shared/model'
import { categories, projectStatuses } from '../../shared/model'
import {
  priorities,
  priorityReason,
  inactiveProjects,
  isOverdue,
  localDate,
  projectProgress,
  activeDevelopmentProjects,
  recentProjects,
  recentTasks,
} from '../tracking/rules'
import { TaskRow } from '../tasks/TaskRow'
import { ActivityCharts } from '../tracking/ActivityCharts'
import { DayPlanner } from '../planning/DayPlanner'
import { SessionPanel } from '../tracking/SessionPanel'
export function Dashboard({
  onTask,
  onProject,
}: {
  onTask: (task?: Task) => void
  onProject: (project: Project) => void
}) {
  const { state, dispatch, completingIds } = useWorkspace()
  const [offlineOnly, setOfflineOnly] = useState(false)
  const recommended = priorities(state, offlineOnly)
  const open = state.sessions.find((s) => !s.endedAt)
  const current = state.tasks.find((t) => t.id === open?.taskId) ?? recommended[0]
  const paused = recentTasks(state).filter(
    (t) => t.id !== current?.id && ['paused', 'blocked'].includes(t.status),
  )
  const overdue = state.tasks.filter((t) => isOverdue(t))
  const neglected = inactiveProjects(state.projects)
  const projectAlerts = state.projects.filter(
    (p) => p.status === 'blocked' || p.status === 'paused' || neglected.some((n) => n.id === p.id),
  )
  const allToday = recentTasks(state).filter(
    (t) =>
      t.dueDate === localDate() &&
      (!['done', 'cancelled'].includes(t.status) || completingIds.has(t.id)),
  )
  const today = offlineOnly ? allToday.filter((t) => t.offline) : allToday
  const todayActiveCount = state.tasks.filter(
    (t) =>
      t.dueDate === localDate() &&
      !['done', 'cancelled'].includes(t.status) &&
      (!offlineOnly || t.offline),
  ).length
  const hiddenByOffline = offlineOnly ? allToday.length - today.length : 0
  const devCount = activeDevelopmentProjects(state.projects).length
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="date-line">
            {new Date().toLocaleDateString('fr', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </p>
          <h1>Aujourd’hui</h1>
          <p>{todayActiveCount} échéance(s) aujourd’hui. Commence par une seule action.</p>
        </div>
        <button
          className={`button ${offlineOnly ? 'selected' : 'secondary'}`}
          onClick={() => setOfflineOnly(!offlineOnly)}
          aria-pressed={offlineOnly}
        >
          <Icon key={String(offlineOnly)} name="bolt" size={17} animate="pop" />
          {offlineOnly ? 'Sans électricité' : 'J’ai de l’électricité'}
        </button>
      </div>
      <div className="dashboard-top">
        {open ? (
          <SessionPanel onTask={onTask} variant="focus" />
        ) : (
          <section className="focus-card">
            <div className="focus-label">
              {current?.status === 'paused' ? 'Reprendre là où tu en étais' : 'À faire maintenant'}
              <Icon name="compass" size={23} />
            </div>
            <div
              className="focus-body"
              key={current?.id ?? (offlineOnly ? 'empty-offline' : 'empty')}
            >
              {current ? (
                <>
                  <div className="focus-meta">
                    {state.projects.find((p) => p.id === current.projectId)?.name ??
                      categories[current.category]}
                    <span>{current.estimate} min</span>
                  </div>
                  <h2>{current.title}</h2>
                  <p className="focus-reason">
                    {current.status === 'paused'
                      ? 'Cette tâche est en pause. Reprends-la quand tu es prêt.'
                      : priorityReason(current)}
                  </p>
                  <div className="focus-bottom">
                    <button
                      className="button primary"
                      onClick={() =>
                        dispatch({
                          type: 'session.start',
                          taskId: current.id,
                          sessionId: crypto.randomUUID(),
                        })
                      }
                    >
                      <Icon name="play" size={16} />
                      {current.status === 'paused'
                        ? 'Reprendre la session'
                        : 'Commencer la session'}
                    </button>
                    <button className="text-button" onClick={() => onTask(current)}>
                      Voir la tâche
                      <Icon name="arrow" size={15} />
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <h2>
                    {offlineOnly
                      ? 'Trouvons une action sans électricité.'
                      : 'Un peu de place pour avancer.'}
                  </h2>
                  <p className="focus-reason">
                    {offlineOnly
                      ? 'Ajoute une tâche réalisable hors connexion ou ajuste tes tâches existantes.'
                      : 'Ajoute une première tâche. Pas besoin de tout organiser pour commencer.'}
                  </p>
                  <button className="button primary" onClick={() => onTask()}>
                    <Icon name="plus" size={17} />
                    Ajouter une tâche
                  </button>
                </>
              )}
            </div>
          </section>
        )}
        <section className="panel priorities-panel">
          <div className="section-heading">
            <h2>Pour la suite</h2>
            <Icon name="flag" size={17} />
          </div>
          {recommended
            .filter((t) => t.id !== current?.id)
            .slice(0, 3)
            .map((t, i) => (
              <button className="priority-item" key={t.id} onClick={() => onTask(t)}>
                <span className={`priority-number n${i}`}>{String(i + 1).padStart(2, '0')}</span>
                <span>
                  <strong>{t.title}</strong>
                  <small>
                    {categories[t.category]}
                    <span>{t.estimate} min</span>
                  </small>
                </span>
                <Icon name="chevron" size={14} />
              </button>
            ))}
          {!recommended.some((t) => t.id !== current?.id) && (
            <p className="empty-inline">Aucune autre tâche à proposer pour le moment.</p>
          )}
          <p className="panel-note">
            Tes tâches à reprendre et ton activité récente passent devant.
          </p>
        </section>
      </div>
      <DayPlanner onTask={onTask} compact />
      <div className="dashboard-middle">
        <section className="panel day-tasks">
          <div className="section-heading">
            <h2>
              Échéances aujourd’hui <span className="count">{todayActiveCount}</span>
            </h2>
            <Link className="text-button" to="/tasks">
              Toutes les tâches
              <Icon name="arrow" size={15} />
            </Link>
          </div>
          {offlineOnly && (
            <div className="filter-strip">
              <span>
                Mode sans électricité actif
                {hiddenByOffline > 0 ? ` · ${hiddenByOffline} tâche(s) masquée(s)` : ''}
              </span>
              <button type="button" className="text-button" onClick={() => setOfflineOnly(false)}>
                Tout afficher
              </button>
            </div>
          )}
          {today.slice(0, 5).map((t) => (
            <TaskRow key={t.id} task={t} onEdit={onTask} willLeave />
          ))}
          {!today.length && (
            <div className="empty-inline">
              <Icon name="leaf" size={25} />
              <p>Aucune tâche avec une échéance aujourd’hui.</p>
              <button className="text-button" onClick={() => onTask()}>
                Choisir une prochaine action
              </button>
            </div>
          )}
          <button className="add-row" onClick={() => onTask()}>
            <Icon name="plus" size={17} />
            Capturer une tâche ou une idée
          </button>
        </section>
        <section className="panel resume-panel">
          <div className="section-heading">
            <h2>
              Retrouver le fil <span className="count">{paused.length}</span>
            </h2>
            <Icon name="pause" size={17} />
          </div>
          {paused.slice(0, 3).map((t) => (
            <div className="resume-item-row" key={t.id}>
              <button className="resume-item" onClick={() => onTask(t)}>
                <Icon
                  name={t.status === 'blocked' ? 'flag' : 'pause'}
                  size={17}
                  className="resume-icon"
                />
                <span>
                  <strong>{t.title}</strong>
                  <small>
                    {state.projects.find((p) => p.id === t.projectId)?.name ??
                      categories[t.category]}
                  </small>
                  <em>
                    {t.status === 'blocked' ? 'Bloquée' : 'En pause'}
                    {t.interruptions.at(-1)?.checkDate &&
                      ` · À vérifier le ${t.interruptions.at(-1)!.checkDate}`}
                  </em>
                </span>
              </button>
              {t.status === 'paused' && (
                <button
                  type="button"
                  className="icon-button resume-quick-btn"
                  aria-label={`Reprendre ${t.title}`}
                  title="Reprendre"
                  onClick={() =>
                    dispatch({
                      type: 'session.start',
                      taskId: t.id,
                      sessionId: crypto.randomUUID(),
                    })
                  }
                >
                  <Icon name="play" size={16} />
                </button>
              )}
            </div>
          ))}
          {!paused.length && (
            <p className="empty-inline">
              Aucun fil en suspens. Tes notes de reprise seront toujours à portée de main.
            </p>
          )}
          <div className="gentle-note">
            <Icon name="leaf" size={17} />
            <p>Une interruption n’efface pas le chemin parcouru.</p>
          </div>
        </section>
      </div>
      {(overdue.length > 0 || projectAlerts.length > 0 || devCount > 2) && (
        <section className="attention-strip">
          <Icon name="flag" size={18} />
          <div>
            <strong>Un peu d’attention</strong>
            <p>
              {overdue.length > 0 && `${overdue.length} tâche(s) en retard. `}
              {devCount > 2 &&
                `${devCount} projets de développement actifs : en garder deux peut aider. `}
              {projectAlerts.map((p) => (
                <button className="text-button" key={p.id} onClick={() => onProject(p)}>
                  {p.name} :{' '}
                  {p.status === 'blocked'
                    ? p.blocker || 'bloqué'
                    : p.status === 'paused'
                      ? 'en pause'
                      : 'sans activité depuis 7 jours'}
                </button>
              ))}
            </p>
          </div>
        </section>
      )}
      <ActivityCharts compact />
      <section className="projects-preview">
        <div className="section-heading">
          <h2>Les projets que tu fais avancer</h2>
          <Link className="text-button" to="/projects">
            Voir les projets
            <Icon name="arrow" size={15} />
          </Link>
        </div>
        <div className="project-mini-grid">
          {recentProjects(state)
            .filter((p) => ['active', 'planned'].includes(p.status))
            .slice(0, 3)
            .map((p) => {
              const progress = projectProgress(p, state.tasks)
              return (
                <button className="project-mini" key={p.id} onClick={() => onProject(p)}>
                  <div className="project-mini-meta">
                    <span className="muted">{categories[p.category]}</span>
                    <span className={`status-badge ${p.status}`}>{projectStatuses[p.status]}</span>
                    <Icon name="chevron" size={15} />
                  </div>
                  <h3>{p.name}</h3>
                  <div className="progress-line">
                    <span style={{ width: `${progress.percent}%` }} />
                  </div>
                  <small>
                    {progress.done} / {progress.total} tâches terminées
                  </small>
                </button>
              )
            })}
        </div>
        {!state.projects.length && (
          <p className="muted">
            Tu peux commencer avec une tâche seule, puis créer un projet quand tu en as besoin.
          </p>
        )}
      </section>
    </>
  )
}
