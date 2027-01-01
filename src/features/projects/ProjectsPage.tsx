import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { categories, projectStatuses, type Project } from '../../shared/model'
import { Icon } from '../../shared/components/Icon'
import { activeDevelopmentProjects, projectProgress, inactiveProjects, recentProjects } from '../tracking/rules'
export function ProjectsPage({ onProject }: { onProject: (project?: Project) => void }) {
  const { state } = useWorkspace()
  const [filter, setFilter] = useState('all')
  const count = activeDevelopmentProjects(state.projects).length
  const inactive = inactiveProjects(state.projects)
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="date-line">Des engagements visibles</p>
          <h1>Mes projets</h1>
          <p>Finir ce qui compte. Garder une porte ouverte pour le reste.</p>
        </div>
        <button className="button primary" onClick={() => onProject()}>
          <Icon name="plus" size={17} />
          Nouveau projet
        </button>
      </div>
      <div className={`project-limit ${count > 2 ? 'warning' : ''}`}>
        <Icon name="compass" />
        <p>
          <strong>{count} / 2 projets de développement actifs</strong>
          <span>
            {count > 2
              ? 'Une suggestion : mettre un projet en pause pour retrouver de la marge.'
              : 'Une limite souple pour protéger ton attention. Les études et la communauté restent à part.'}
          </span>
        </p>
      </div>
      <div className="filters">
        <label>
          Afficher{' '}
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">Tous les projets</option>
            {Object.entries(projectStatuses).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="project-grid">
        {recentProjects(state)
          .filter((p) => filter === 'all' || p.status === filter)
          .map((p) => {
            const progress = projectProgress(p, state.tasks)
            return (
              <article key={p.id} className="panel project-card">
                <div className="project-card-meta">
                  <span className={`category-label ${p.category}`}>{categories[p.category]}</span>
                  <span className={`status-badge ${p.status}`}>{projectStatuses[p.status]}</span>
                  <button
                    className="icon-button"
                    aria-label={`Modifier ${p.name}`}
                    onClick={() => onProject(p)}
                  >
                    <Icon name="edit" size={17} />
                  </button>
                </div>
                <h2>
                  <Link to={`/projects/${p.id}`}>{p.name}</Link>
                </h2>
                <p>{p.goal || p.description || 'Préciser l’objectif du projet.'}</p>
                <div className="progress-line">
                  <span style={{ width: `${progress.percent}%` }} />
                </div>
                <small>
                  {progress.done} / {progress.total} tâches terminées
                </small>
                <div className="next-action">
                  <Icon name="arrow" size={17} />
                  <p>{p.nextAction || 'Définir la prochaine action'}</p>
                </div>
                {p.blocker && <p className="warning-text">Blocage : {p.blocker}</p>}
                {inactive.some((n) => n.id === p.id) && (
                  <p className="warning-text">Sans activité depuis au moins 7 jours.</p>
                )}
                {p.deadline && <small>Échéance : {p.deadline}</small>}
                <Link to={`/projects/${p.id}`} className="project-open">
                  Ouvrir le projet
                  <Icon name="arrow" size={16} />
                </Link>
              </article>
            )
          })}
      </div>
      {!state.projects.length && (
        <div className="empty-state">
          <Icon name="projects" size={36} />
          <h2>Quel projet veux-tu faire avancer ?</h2>
          <p>Commence avec un objectif et une prochaine action.</p>
          <button className="button primary" onClick={() => onProject()}>
            Créer mon premier projet
          </button>
        </div>
      )}
    </>
  )
}
