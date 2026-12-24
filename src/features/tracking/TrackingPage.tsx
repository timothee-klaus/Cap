import { useWorkspace } from '../../app/WorkspaceProvider'
import { ActivityCharts } from './ActivityCharts'
import { formatDuration, sessionDuration } from './rules'
export function TrackingPage() {
  const { state } = useWorkspace()
  const completed = state.tasks.filter((t) => t.status === 'done')
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="date-line">Observer pour ajuster</p>
          <h1>Mon activité</h1>
          <p>Du temps réellement investi, des résultats concrets.</p>
        </div>
        <span className="page-meta">{completed.length} tâche(s) terminée(s)</span>
      </div>
      <ActivityCharts />
      <section className="panel session-history">
        <div className="section-heading">
          <h2>Journal des sessions</h2>
          <span className="muted">{state.sessions.length} session(s)</span>
        </div>
        {state.sessions.toReversed().map((s) => (
          <div className="history-row" key={s.id}>
            <div>
              <strong>{state.tasks.find((t) => t.id === s.taskId)?.title}</strong>
              <small>
                {new Date(s.startedAt).toLocaleString('fr')} ·{' '}
                {s.endedAt ? 'Terminée' : s.segments.some((p) => !p.end) ? 'En cours' : 'En pause'}
              </small>
              {s.note && <p>{s.note}</p>}
            </div>
            <span>{formatDuration(sessionDuration(s))}</span>
          </div>
        ))}
        {!state.sessions.length && (
          <div className="empty-state">
            <h2>Le premier pas compte.</h2>
            <p>Démarre une session depuis une tâche. Son temps et son résultat apparaîtront ici.</p>
          </div>
        )}
      </section>
    </>
  )
}
