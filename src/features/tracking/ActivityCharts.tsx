import { useWorkspace } from '../../app/WorkspaceProvider'
import { categories, type Category } from '../../shared/model'
import { formatDuration, durationInRange, weekActivity } from './rules'
export function ActivityCharts({ compact = false }: { compact?: boolean }) {
  const { state } = useWorkspace()
  const now = new Date()
  const days = weekActivity(state, now)
  const total = days.reduce((n, d) => n + d.duration, 0)
  const max = Math.max(3600000, ...days.map((d) => d.duration))
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)
  const byCategory = Object.entries(categories).map(([key, label]) => ({
    key: key as Category,
    label,
    duration: state.sessions
      .filter((s) => state.tasks.find((t) => t.id === s.taskId)?.category === key)
      .reduce((n, s) => n + durationInRange(s, +start, +now), 0),
  }))
  return (
    <div className={`charts-grid ${compact ? 'compact' : ''}`}>
      <section className="panel activity-chart">
        <div className="section-heading">
          <h2>Ton rythme</h2>
          <span className="muted">7 derniers jours</span>
        </div>
        <div className="chart-total">
          {formatDuration(total)}
          <span>de travail enregistré</span>
        </div>
        <div
          className="bar-chart"
          role="img"
          aria-label={days.map((d) => `${d.label} : ${formatDuration(d.duration)}`).join(', ')}
        >
          {days.map((d, i) => (
            <div className={`bar-column ${i === 6 ? 'today' : ''}`} key={d.date}>
              <div className="bar-track">
                <div className="bar-fill" style={{ height: `${(d.duration / max) * 100}%` }} />
                <span className="bar-tooltip">{formatDuration(d.duration)}</span>
              </div>
              <span>{d.label}</span>
            </div>
          ))}
        </div>
        {!total && (
          <p className="chart-footnote">Ta première session donnera vie à ce graphique.</p>
        )}
      </section>
      <section className="panel distribution">
        <div className="section-heading">
          <h2>Où va ton temps ?</h2>
          <span className="muted">Cette semaine</span>
        </div>
        <div className="distribution-body">
          <div className="time-orbit" aria-hidden="true">
            <span>
              {state.sessions.filter((s) => s.endedAt && Date.parse(s.endedAt) >= +start).length}
              <small>
                sessions
                <br />
                terminées
              </small>
            </span>
            <svg viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="51" />
              {(() => {
                let offset = 0
                return byCategory.map((c) => {
                  const length = total ? (c.duration / total) * 320.44 : 0
                  const previous = offset
                  offset += length
                  return (
                    <circle
                      key={c.key}
                      className={c.key}
                      cx="60"
                      cy="60"
                      r="51"
                      strokeDasharray={`${length} 320.44`}
                      strokeDashoffset={-previous}
                    />
                  )
                })
              })()}
            </svg>
          </div>
          <div className="legend">
            {byCategory.map((c) => (
              <div key={c.key}>
                <span>
                  <i className={`category-dot ${c.key}`} />
                  {c.label}
                </span>
                <strong>{formatDuration(c.duration)}</strong>
              </div>
            ))}
          </div>
        </div>
        <p className="chart-footnote">Les pauses sont exclues du temps investi.</p>
      </section>
    </div>
  )
}
