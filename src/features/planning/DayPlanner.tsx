import { Fragment, useState, type DragEvent } from 'react'
import { Link } from 'react-router-dom'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { Icon } from '../../shared/components/Icon'
import type { PlanningBlock, Task } from '../../shared/model'
import { minutesTime, planningKinds, timeMinutes } from '../../shared/planning'
import { localDate } from '../tracking/rules'
import { shiftDay } from '../calendar/dates'
import { PlanningBlockForm, type PlanningDraft } from './PlanningBlockForm'
import { dayBlocks } from './rules'

export function DayPlanner({
  onTask,
  compact = false,
}: {
  onTask: (task: Task) => void
  compact?: boolean
}) {
  const { state, dispatch } = useWorkspace()
  const [date, setDate] = useState(localDate)
  const [draft, setDraft] = useState<PlanningDraft | null>(null)
  const [dragged, setDragged] = useState<string | null>(null)
  const blocks = dayBlocks(state, date)
  const openSession = state.sessions.find((session) => !session.endedAt)
  const history = state.planningBlocks
    .filter(
      (block) => block.planningDate === date && ['cancelled', 'interrupted'].includes(block.status),
    )
    .toSorted((a, b) => a.startTime.localeCompare(b.startTime))
  const unscheduled = state.tasks.filter(
    (task) =>
      !['done', 'cancelled'].includes(task.status) &&
      !state.planningBlocks.some(
        (block) =>
          block.taskId === task.id &&
          block.status === 'planned' &&
          block.planningDate >= localDate(),
      ),
  )
  function reorder(id: string, direction: number) {
    const ids = blocks.map((block) => block.id),
      index = ids.indexOf(id),
      next = index + direction
    if (index < 0 || next < 0 || next >= ids.length) return
    ;[ids[index], ids[next]] = [ids[next], ids[index]]
    dispatch({ type: 'planning.reorder', date, orderedIds: ids })
  }
  function drop(event: DragEvent<HTMLElement>, target: PlanningBlock) {
    event.preventDefault()
    const id = event.dataTransfer.getData('text/cap-planning-block') || dragged
    setDragged(null)
    if (!id || id === target.id || !blocks.some((block) => block.id === id)) return
    const ids = blocks.map((block) => block.id).filter((value) => value !== id)
    const rect = event.currentTarget.getBoundingClientRect()
    const index = ids.indexOf(target.id) + (event.clientY > rect.top + rect.height / 2 ? 1 : 0)
    ids.splice(index, 0, id)
    dispatch({ type: 'planning.reorder', date, orderedIds: ids })
  }
  function replan(task: Task, source?: PlanningBlock) {
    const previous =
      source ??
      state.planningBlocks
        .filter(
          (block) =>
            block.taskId === task.id &&
            (block.status === 'interrupted' ||
              (block.status === 'planned' && block.planningDate < localDate())),
        )
        .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
    setDraft({ block: previous, taskId: task.id, date, mode: 'replan' })
  }
  if (compact)
    return (
      <section className="panel planning-preview" aria-labelledby="planning-preview-heading">
        <header>
          <h2 id="planning-preview-heading">Planning du jour</h2>
          <div>
            <Link to="/planning">Ouvrir le planning</Link>
            <button
              className="icon-button"
              aria-label="Ajouter un créneau"
              title="Ajouter un créneau"
              onClick={() => setDraft({ date })}
            >
              <Icon name="plus" size={18} />
            </button>
          </div>
        </header>
        {blocks.length ? (
          <ol>
            {blocks.slice(0, 3).map((block) => (
              <li key={block.id}>
                <time>
                  {block.startTime}
                  <span>{minutesTime(timeMinutes(block.startTime) + block.durationMinutes)}</span>
                </time>
                <button
                  onClick={() => {
                    const task = state.tasks.find((item) => item.id === block.taskId)
                    if (task) onTask(task)
                    else setDraft({ date, block, mode: 'edit' })
                  }}
                >
                  <strong>{block.title}</strong>
                  <span>
                    {planningKinds[block.kind]}
                    {block.status === 'done' ? ' — terminé' : ''}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p>Aucun créneau réservé aujourd’hui. Tes tâches restent disponibles librement.</p>
        )}
        {blocks.length > 3 && (
          <Link className="planning-preview-more" to="/planning">
            Voir les {blocks.length} créneaux
          </Link>
        )}
        {draft && <PlanningBlockForm draft={draft} onClose={() => setDraft(null)} />}
      </section>
    )
  return (
    <section className="panel planning-panel" aria-labelledby="planning-heading">
      <header className="planning-heading">
        <div>
          <h2 id="planning-heading">Ma journée</h2>
          <p>Les créneaux prévus, indépendamment des échéances.</p>
        </div>
        <button className="button primary" onClick={() => setDraft({ date })}>
          <Icon name="plus" size={18} />
          Ajouter un créneau
        </button>
      </header>
      <div className="planning-day-navigation">
        <div>
          <button
            className="icon-button planning-previous"
            aria-label="Jour de planning précédent"
            onClick={() => setDate(shiftDay(date, -1))}
          >
            <Icon name="chevron" size={18} />
          </button>
          <label>
            <span className="sr-only">Date du planning</span>
            <input
              type="date"
              value={date}
              onChange={(event) => {
                if (event.target.value) setDate(event.target.value)
              }}
            />
          </label>
          <button
            className="icon-button"
            aria-label="Jour de planning suivant"
            onClick={() => setDate(shiftDay(date, 1))}
          >
            <Icon name="chevron" size={18} />
          </button>
        </div>
        <button className="text-button" onClick={() => setDate(localDate())}>
          Aujourd’hui
        </button>
      </div>
      {blocks.length ? (
        <ol className="planning-timeline" aria-label="Créneaux de la journée">
          {blocks.map((block, index) => {
            const task = state.tasks.find((item) => item.id === block.taskId)
            const previous = blocks[index - 1]
            const gap = previous
              ? timeMinutes(block.startTime) -
                timeMinutes(previous.startTime) -
                previous.durationMinutes
              : 0
            return (
              <Fragment key={block.id}>
                {gap > 0 && (
                  <li className="planning-gap">
                    <span>
                      {gap >= 60
                        ? `${Math.floor(gap / 60)} h ${gap % 60 ? `${gap % 60} min` : ''}`
                        : `${gap} min`}{' '}
                      disponibles
                    </span>
                    {gap >= 5 && (
                      <button
                        className="text-button"
                        onClick={() =>
                          setDraft({
                            date,
                            durationMinutes: Math.min(25, gap),
                            startTime: minutesTime(
                              timeMinutes(previous.startTime) + previous.durationMinutes,
                            ),
                          })
                        }
                      >
                        Ajouter ici
                      </button>
                    )}
                  </li>
                )}
                <li
                  className={`planning-slot planning-kind-${block.kind} ${block.status === 'done' ? 'is-done' : ''} ${dragged === block.id ? 'is-dragged' : ''}`}
                  draggable={block.status === 'planned'}
                  onDragStart={(event) => {
                    event.dataTransfer.setData('text/cap-planning-block', block.id)
                    event.dataTransfer.effectAllowed = 'move'
                    setDragged(block.id)
                  }}
                  onDragEnd={() => setDragged(null)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => drop(event, block)}
                >
                  <div className="planning-time">
                    <time dateTime={`${date}T${block.startTime}`}>{block.startTime}</time>
                    <span>{minutesTime(timeMinutes(block.startTime) + block.durationMinutes)}</span>
                  </div>
                  <article className="planning-slot-content">
                    <div className="planning-slot-type">
                      <Icon
                        name={
                          block.kind === 'break'
                            ? 'pause'
                            : block.kind === 'leisure'
                              ? 'leaf'
                              : block.kind === 'commitment'
                                ? 'flag'
                                : 'tasks'
                        }
                        size={16}
                      />
                      {planningKinds[block.kind]}
                      <span>
                        {block.durationMinutes} min{block.status === 'done' ? ' — terminé' : ''}
                      </span>
                    </div>
                    <button
                      className="planning-slot-title"
                      onClick={() => setDraft({ date, block, mode: 'edit' })}
                    >
                      {block.title}
                    </button>
                    {task && (
                      <div className="planning-linked-task">
                        <button className="text-button" onClick={() => onTask(task)}>
                          Ouvrir la tâche
                        </button>
                        {task.dueDate && (
                          <span>
                            Échéance :{' '}
                            {new Date(`${task.dueDate}T12:00:00`).toLocaleDateString('fr-FR')}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="planning-slot-actions">
                      <div role="group" aria-label={`Ordre de ${block.title}`}>
                        <button
                          className="icon-button planning-up"
                          aria-label={`Monter le créneau ${block.title}`}
                          title="Monter"
                          disabled={
                            index === 0 || block.status === 'done' || previous?.status === 'done'
                          }
                          onClick={() => reorder(block.id, -1)}
                        >
                          <Icon name="chevron" size={17} />
                        </button>
                        <button
                          className="icon-button planning-down"
                          aria-label={`Descendre le créneau ${block.title}`}
                          title="Descendre"
                          disabled={
                            index === blocks.length - 1 ||
                            block.status === 'done' ||
                            blocks[index + 1]?.status === 'done'
                          }
                          onClick={() => reorder(block.id, 1)}
                        >
                          <Icon name="chevron" size={17} />
                        </button>
                      </div>
                      <button
                        className="icon-button"
                        aria-label={`Modifier le créneau ${block.title}`}
                        title="Modifier l’horaire"
                        onClick={() => setDraft({ date, block, mode: 'edit' })}
                      >
                        <Icon name="edit" size={17} />
                      </button>
                      {block.status === 'planned' && (
                        <button
                          className="icon-button"
                          aria-label={`Terminer le créneau ${block.title}`}
                          title="Terminer le créneau"
                          onClick={() =>
                            dispatch({ type: 'planning.save', block: { ...block, status: 'done' } })
                          }
                        >
                          <Icon name="check" size={18} />
                        </button>
                      )}
                      {task && ['paused', 'blocked'].includes(task.status) && (
                        <button className="text-button" onClick={() => replan(task, block)}>
                          Replanifier
                        </button>
                      )}
                    </div>
                  </article>
                </li>
              </Fragment>
            )
          })}
        </ol>
      ) : (
        <div className="planning-empty">
          <Icon name="calendar" size={27} />
          <p>Aucun créneau prévu pour cette journée.</p>
          <span>Ajoute une tâche, une pause, un loisir ou un engagement.</span>
        </div>
      )}
      {history.length > 0 && (
        <details className="planning-history">
          <summary>
            {history.length} créneau{history.length > 1 ? 'x' : ''} interrompu
            {history.length > 1 ? 's' : ''} ou annulé{history.length > 1 ? 's' : ''}
          </summary>
          <ul>
            {history.map((block) => (
              <li key={block.id}>
                <span>
                  <time>{block.startTime}</time> {block.title}
                  <small>{block.status === 'interrupted' ? 'Interrompu' : 'Annulé'}</small>
                </span>
                {block.status === 'interrupted' && (
                  <button
                    className="button secondary"
                    onClick={() => setDraft({ date, block, mode: 'replan' })}
                  >
                    Replanifier
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      <details className="planning-backlog">
        <summary>
          <span>Tâches flexibles</span>
          <span>{unscheduled.length}</span>
        </summary>
        <p className="planning-flex-note">
          Ces tâches n’ont pas de créneau à venir. Tu peux les prendre quand tu as du temps ;
          réserver un horaire reste facultatif.
        </p>
        {unscheduled.length ? (
          <ul>
            {unscheduled.map((task) => (
              <li key={task.id}>
                <button className="planning-backlog-task" onClick={() => onTask(task)}>
                  <strong>{task.title}</strong>
                  <span>
                    {task.status === 'paused'
                      ? 'En pause'
                      : task.status === 'blocked'
                        ? 'Bloquée'
                        : `${task.estimate} min estimées`}
                    {task.dueDate
                      ? ` — échéance le ${new Date(`${task.dueDate}T12:00:00`).toLocaleDateString('fr-FR')}`
                      : ''}
                  </span>
                </button>
                <div className="planning-flex-actions">
                  <button
                    className="icon-button"
                    aria-label={`${task.status === 'paused' ? 'Reprendre' : 'Démarrer'} librement ${task.title}`}
                    title="Travailler maintenant, sans créneau"
                    disabled={
                      task.status === 'blocked' ||
                      !!(
                        openSession &&
                        (openSession.taskId !== task.id ||
                          openSession.segments.some((segment) => !segment.end))
                      )
                    }
                    onClick={() =>
                      dispatch({
                        type: 'session.start',
                        taskId: task.id,
                        sessionId: crypto.randomUUID(),
                      })
                    }
                  >
                    <Icon name="play" size={17} />
                  </button>
                  <button
                    className="button secondary"
                    onClick={() =>
                      task.status === 'paused' ? replan(task) : setDraft({ date, taskId: task.id })
                    }
                  >
                    {task.status === 'paused' ? 'Replanifier' : 'Prévoir un créneau'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="planning-backlog-empty">
            Toutes tes tâches ouvertes ont un créneau à venir.
          </p>
        )}
      </details>
      {draft && (
        <PlanningBlockForm
          key={`${draft.mode ?? 'create'}:${draft.block?.id ?? draft.taskId ?? 'new'}`}
          draft={draft}
          onClose={() => setDraft(null)}
        />
      )}
    </section>
  )
}
