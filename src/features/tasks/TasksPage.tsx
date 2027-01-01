import { useState } from 'react'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { taskStatuses, type Task } from '../../shared/model'
import { Icon } from '../../shared/components/Icon'
import { TaskRow } from './TaskRow'
import { recentTasks } from '../tracking/rules'
export function TasksPage({ onTask }: { onTask: (task?: Task) => void }) {
  const { state, completingIds } = useWorkspace()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('pending')
  const [project, setProject] = useState('all')
  const filtered = recentTasks(state)
    .filter(
      (t) =>
        t.title.toLocaleLowerCase('fr').includes(search.toLocaleLowerCase('fr')) &&
        (filter === 'all' ||
          (filter === 'pending'
            ? !['done', 'cancelled'].includes(t.status) || completingIds.has(t.id)
            : t.status === filter)) &&
        (project === 'all' || (project === 'inbox' ? !t.projectId : t.projectId === project)),
    )
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="date-line">De l’idée à l’action</p>
          <h1>Mes tâches</h1>
          <p>Tout capturer, puis choisir ce qui mérite ton attention.</p>
        </div>
        <button className="button primary" onClick={() => onTask()}>
          <Icon name="plus" size={17} />
          Nouvelle tâche
        </button>
      </div>
      <div className="filters">
        <label className="search-field">
          <span className="sr-only">Rechercher une tâche</span>
          <input
            placeholder="Rechercher une tâche…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label>
          <span className="sr-only">Filtrer par statut</span>
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="pending">À avancer</option>
            <option value="all">Tous les statuts</option>
            {Object.entries(taskStatuses).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Filtrer par projet</span>
          <select value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="all">Tous les projets</option>
            <option value="inbox">Boîte de réception</option>
            {state.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <section className="panel">
        <div className="section-heading">
          <h2>{filtered.length} tâche(s)</h2>
          <span className="muted">À reprendre, puis activité récente</span>
        </div>
        {filtered.map((t) => (
          <TaskRow key={t.id} task={t} onEdit={onTask} willLeave={filter === 'pending'} />
        ))}
        {!filtered.length && (
          <div className="empty-state">
            <Icon name="inbox" size={36} />
            <h2>De la place pour la suite.</h2>
            <p>Aucune tâche ne correspond à cette vue.</p>
            <button className="button secondary" onClick={() => onTask()}>
              Ajouter une tâche
            </button>
          </div>
        )}
      </section>
    </>
  )
}
