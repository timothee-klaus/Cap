import { useEffect, useState, type FormEvent } from 'react'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { Icon } from '../../shared/components/Icon'
import { Modal } from '../../shared/components/Modal'
import { formatClock, sessionDuration } from './rules'
import type { Task } from '../../shared/model'
import { SessionCorrection } from './SessionCorrection'
import { ProductivityReminders } from './ProductivityReminders'
import { categories } from '../../shared/model'
export function SessionPanel({
  onTask,
  variant = 'compact',
}: {
  onTask: (task: Task) => void
  variant?: 'compact' | 'focus'
}) {
  const { state, dispatch } = useWorkspace()
  const session = state.sessions.find((s) => !s.endedAt)
  const task = state.tasks.find((t) => t.id === session?.taskId)
  const [now, setNow] = useState(Date.now)
  const [dialog, setDialog] = useState<'pause' | 'finish' | 'correct' | null>(null)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  if (!session || !task) return null
  const running = session.segments.some((s) => !s.end)
  return (
    <>
      <section
        className={
          variant === 'focus' ? 'focus-card session-focus' : 'session-panel session-compact'
        }
        aria-label="Session actuelle"
      >
        <div className="session-overview">
          <div className="session-label">
            <span className={`status-light ${running ? 'running' : ''}`} />
            <span>{running ? 'Session en cours' : 'Session en pause'}</span>
            {variant === 'compact' && (
              <button className="session-task-title" onClick={() => onTask(task)}>
                {task.title}
                <Icon name="chevron" size={14} />
              </button>
            )}
          </div>
          <output className="timer" aria-label="Temps de travail effectif" aria-live="off">
            {formatClock(sessionDuration(session, now))}
          </output>
        </div>
        {variant === 'focus' && (
          <div className="session-focus-content">
            <p className="focus-meta">
              {state.projects.find((p) => p.id === task.projectId)?.name ??
                categories[task.category]}
            </p>
            <h2>
              <button className="session-task-title" onClick={() => onTask(task)}>
                {task.title}
                <Icon name="chevron" size={18} />
              </button>
            </h2>
            {!running && <p className="muted">Reprendre là où tu en étais</p>}
          </div>
        )}
        <ProductivityReminders scope="session" />
        <div className="session-actions">
          <button className="text-button" onClick={() => setDialog('correct')}>
            Corriger le temps
          </button>
          {running ? (
            <button className="button secondary" onClick={() => setDialog('pause')}>
              <Icon key="pause" name="pause" size={16} animate="pop" />
              Interrompre
            </button>
          ) : (
            <button
              className="button secondary"
              onClick={() =>
                dispatch({ type: 'session.start', taskId: task.id, sessionId: crypto.randomUUID() })
              }
            >
              <Icon key="play" name="play" size={16} animate="pop" />
              Reprendre
            </button>
          )}
          <button className="button primary" onClick={() => setDialog('finish')}>
            Terminer la session
          </button>
        </div>
      </section>
      {dialog === 'pause' && <PauseForm onClose={() => setDialog(null)} />}
      {dialog === 'finish' && <FinishForm onClose={() => setDialog(null)} />}
      {dialog === 'correct' && (
        <SessionCorrection session={session} onClose={() => setDialog(null)} />
      )}
    </>
  )
}
function PauseForm({ onClose }: { onClose: () => void }) {
  const { dispatch } = useWorkspace()
  const [reason, setReason] = useState('Imprévu')
  const [completed, setCompleted] = useState('')
  const [remaining, setRemaining] = useState('')
  const [nextAction, setNextAction] = useState('')
  const [condition, setCondition] = useState('')
  const [checkDate, setCheckDate] = useState('')
  const [blocked, setBlocked] = useState(false)
  function submit(e: FormEvent) {
    e.preventDefault()
    if (
      dispatch({
        type: 'session.pause',
        blocked,
        interruption: {
          at: new Date().toISOString(),
          reason,
          completed,
          remaining,
          nextAction: nextAction.trim(),
          condition,
          checkDate,
        },
      })
    )
      onClose()
  }
  return (
    <Modal title="Garder le fil pour plus tard" onClose={onClose}>
      <p className="muted">
        Tu peux interrompre sans rien remplir. La note de reprise est facultative.
      </p>
      <form className="form" onSubmit={submit}>
        <label>
          Prochaine action concrète
          <input
            autoFocus
            value={nextAction}
            onChange={(e) => setNextAction(e.target.value)}
            placeholder="À la reprise, je commence par…"
          />
        </label>
        <label>
          Raison
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            {[
              'Imprévu',
              'Coupure d’électricité',
              'Responsabilité familiale',
              'Manque d’énergie',
              'Dépendance externe',
              'Pause volontaire',
            ].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <details>
          <summary>Ajouter du contexte</summary>
          <div className="form">
            <label>
              Déjà réalisé
              <textarea value={completed} onChange={(e) => setCompleted(e.target.value)} rows={2} />
            </label>
            <label>
              Reste à faire
              <textarea value={remaining} onChange={(e) => setRemaining(e.target.value)} rows={2} />
            </label>
          </div>
        </details>
        <label className="check-label">
          <input type="checkbox" checked={blocked} onChange={(e) => setBlocked(e.target.checked)} />{' '}
          Une condition extérieure empêche la reprise
        </label>
        {blocked && (
          <>
            <label>
              Condition de reprise
              <input required value={condition} onChange={(e) => setCondition(e.target.value)} />
            </label>
            <label>
              Date de vérification
              <input type="date" value={checkDate} onChange={(e) => setCheckDate(e.target.value)} />
            </label>
          </>
        )}
        <div className="form-actions">
          <button type="button" className="button secondary" onClick={onClose}>
            Annuler
          </button>
          <button className="button primary" type="submit">
            Enregistrer et interrompre
          </button>
        </div>
      </form>
    </Modal>
  )
}
function FinishForm({ onClose }: { onClose: () => void }) {
  const { dispatch } = useWorkspace()
  const [note, setNote] = useState('')
  const [complete, setComplete] = useState(false)
  return (
    <Modal title="Un pas de plus" onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          if (dispatch({ type: 'session.finish', note, complete })) onClose()
        }}
      >
        <label>
          Résultat de la session
          <textarea
            autoFocus
            rows={3}
            placeholder="Qu’as-tu fait avancer ?"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <label className="check-label">
          <input
            type="checkbox"
            checked={complete}
            onChange={(e) => setComplete(e.target.checked)}
          />{' '}
          La tâche est terminée
        </label>
        <button className="button primary" type="submit">
          Enregistrer la session
        </button>
      </form>
    </Modal>
  )
}
