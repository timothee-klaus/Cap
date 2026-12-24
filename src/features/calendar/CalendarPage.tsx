import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { Icon } from '../../shared/components/Icon'
import { categories, type Project, type Task } from '../../shared/model'
import { localDate } from '../tracking/rules'
import {
  collectDeadlines,
  formatDay,
  kindLabels,
  monthDays,
  parseDay,
  shiftDay,
  shiftMonth,
  type Deadline,
  type DeadlineKind,
} from './dates'

type Props = {
  onTask: (task: Task) => void
  onProject: (project: Project) => void
  onCreate: (date: string) => void
}
const weekdays = ['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.', 'Dim.']
export function CalendarPage({ onTask, onProject, onCreate }: Props) {
  const { state } = useWorkspace()
  const [today, setToday] = useState(localDate)
  const [selected, setSelected] = useState(today)
  const [month, setMonth] = useState(today.slice(0, 7))
  const [view, setView] = useState<'month' | 'agenda'>('month')
  const [kind, setKind] = useState<DeadlineKind | 'all'>('all')
  const [includeCompleted, setIncludeCompleted] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const dayButtons = useRef(new Map<string, HTMLButtonElement>())
  const calendarMonth = useRef<HTMLDivElement>(null)
  const calendarLayout = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const grid = calendarMonth.current,
      layout = calendarLayout.current
    if (!grid || !layout) return
    const measure = () =>
      layout.style.setProperty('--calendar-grid-height', `${grid.getBoundingClientRect().height}px`)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(grid)
    return () => observer.disconnect()
  }, [view])
  useEffect(() => {
    const timer = window.setInterval(() => setToday(localDate()), 60000)
    return () => window.clearInterval(timer)
  }, [])
  const entries = collectDeadlines(state, includeCompleted).filter(
    (entry) => kind === 'all' || entry.kind === kind,
  )
  const inMonth = entries.filter((entry) => entry.date.startsWith(month))
  const overdue = entries.filter((entry) => entry.date < today && !entry.completed)
  const selectedEntries = entries.filter((entry) => entry.date === selected)
  const days = monthDays(`${month}-01`)
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7))
  const grouped = new Map<string, Deadline[]>()
  for (const entry of inMonth) grouped.set(entry.date, [...(grouped.get(entry.date) ?? []), entry])
  function showDay(date: string) {
    selectDate(date)
    setDetailsOpen(true)
  }
  function selectDate(date: string, focus = false) {
    setSelected(date)
    setMonth(date.slice(0, 7))
    if (focus) requestAnimationFrame(() => dayButtons.current.get(date)?.focus())
  }
  function moveMonth(amount: number) {
    selectDate(shiftMonth(selected, amount))
  }
  function onDateKey(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    const weekday = (parseDay(date).getDay() + 6) % 7
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -weekday,
      End: 6 - weekday,
    }
    if (event.key in offsets) {
      event.preventDefault()
      selectDate(shiftDay(date, offsets[event.key]), true)
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault()
      selectDate(shiftMonth(date, event.key === 'PageUp' ? -1 : 1), true)
    }
  }
  function open(entry: Deadline) {
    if (entry.task) onTask(entry.task)
    else if (entry.project) onProject(entry.project)
  }
  function entryList(items: Deadline[], showDate = false) {
    return (
      <ul className="calendar-deadlines">
        {items.map((entry) => (
          <li key={entry.id}>
            <button
              className={`calendar-deadline calendar-kind-${entry.kind} ${entry.completed ? 'is-complete' : ''}`}
              onClick={() => open(entry)}
            >
              <span className="calendar-entry-type">
                <Icon
                  name={
                    entry.kind === 'project'
                      ? 'projects'
                      : entry.kind === 'followup'
                        ? 'clock'
                        : 'tasks'
                  }
                  size={17}
                />
                {kindLabels[entry.kind]}
                {entry.completed && <span>Terminée</span>}
                {!entry.completed && entry.date < today && (
                  <span className="calendar-late">En retard</span>
                )}
              </span>
              <strong>{entry.title}</strong>
              <span className="calendar-entry-context">{entry.context}</span>
              {showDate && (
                <time className="calendar-entry-date" dateTime={entry.date}>
                  {parseDay(entry.date).toLocaleDateString('fr-FR', {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  })}
                </time>
              )}
              <span className="calendar-entry-category">
                {categories[entry.category]}
                <Icon name="chevron" size={16} />
              </span>
            </button>
          </li>
        ))}
      </ul>
    )
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Calendrier</h1>
          <p>Tâches, projets et dates de suivi.</p>
        </div>
        <button className="button primary" onClick={() => onCreate(selected)}>
          <Icon name="plus" size={18} />
          Nouvelle tâche
        </button>
      </div>
      <section className="panel calendar-panel" aria-label="Calendrier des échéances">
        <div className="calendar-toolbar">
          <div className="calendar-month-control">
            <div className="calendar-arrows">
              <button
                className="calendar-icon-button calendar-prev"
                aria-label="Mois précédent"
                onClick={() => moveMonth(-1)}
              >
                <Icon name="chevron" size={20} />
              </button>
              <button
                className="calendar-icon-button"
                aria-label="Mois suivant"
                onClick={() => moveMonth(1)}
              >
                <Icon name="chevron" size={20} />
              </button>
            </div>
            <h2 aria-live="polite">
              {parseDay(`${month}-01`).toLocaleDateString('fr-FR', {
                month: 'long',
                year: 'numeric',
              })}
            </h2>
          </div>
          <div className="calendar-view-controls">
            <button className="calendar-today-button" onClick={() => showDay(today)}>
              Aujourd’hui
            </button>
            <div className="calendar-view-switch" role="group" aria-label="Vue du calendrier">
              <button aria-pressed={view === 'month'} onClick={() => setView('month')}>
                Mois
              </button>
              <button aria-pressed={view === 'agenda'} onClick={() => setView('agenda')}>
                Agenda
              </button>
            </div>
          </div>
        </div>
        <div className="calendar-filters">
          <div className="calendar-kinds" role="group" aria-label="Types d’échéances">
            {(
              [
                ['all', 'Tout'],
                ['task', 'Tâches'],
                ['project', 'Projets'],
                ['followup', 'Suivis'],
              ] as const
            ).map(([value, label]) => (
              <button key={value} aria-pressed={kind === value} onClick={() => setKind(value)}>
                {label}
              </button>
            ))}
          </div>
          <label className="calendar-completed">
            <input
              type="checkbox"
              checked={includeCompleted}
              onChange={(event) => setIncludeCompleted(event.target.checked)}
            />
            Inclure les éléments terminés
          </label>
        </div>
        <div className="calendar-month-summary">
          <p>
            {inMonth.length} échéance{inMonth.length === 1 ? '' : 's'} ce mois-ci
          </p>
          <label>
            <span>Aller au mois</span>
            <input
              type="month"
              aria-label="Aller au mois"
              value={month}
              min="1900-01"
              max="9999-12"
              onChange={(event) => {
                const value = event.target.value
                if (/^\d{4}-\d{2}$/.test(value)) selectDate(`${value}-01`)
              }}
            />
          </label>
        </div>
        {overdue.length > 0 && (
          <details className="calendar-overdue">
            <summary>
              <Icon name="clock" size={17} />
              {overdue.length} échéance{overdue.length === 1 ? '' : 's'} en retard
            </summary>
            {entryList(overdue, true)}
          </details>
        )}
        {view === 'month' ? (
          <div
            ref={calendarLayout}
            className={`calendar-layout ${detailsOpen ? 'with-details' : ''}`}
          >
            <div ref={calendarMonth} className="calendar-month">
              <table className="calendar-table">
                <caption className="sr-only">
                  {parseDay(`${month}-01`).toLocaleDateString('fr-FR', {
                    month: 'long',
                    year: 'numeric',
                  })}{' '}
                  — les flèches permettent de changer de jour, Page précédente et Page suivante de
                  mois.
                </caption>
                <thead>
                  <tr>
                    {weekdays.map((day) => (
                      <th key={day} scope="col">
                        {day}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {weeks.map((week) => (
                    <tr key={week[0]}>
                      {week.map((date) => {
                        const daily = entries.filter((entry) => entry.date === date)
                        const isCurrentMonth = date.startsWith(month)
                        return (
                          <td
                            key={date}
                            className={`calendar-day ${!isCurrentMonth ? 'other-month' : ''} ${date === selected ? 'is-selected' : ''} ${date === today ? 'is-today' : ''}`}
                          >
                            <button
                              ref={(node) => {
                                if (node) dayButtons.current.set(date, node)
                                else dayButtons.current.delete(date)
                              }}
                              className="calendar-day-number"
                              tabIndex={date === selected ? 0 : -1}
                              aria-current={date === today ? 'date' : undefined}
                              aria-pressed={date === selected}
                              aria-label={`${formatDay(date)}, ${daily.length} échéance${daily.length === 1 ? '' : 's'}`}
                              onKeyDown={(event) => onDateKey(event, date)}
                              onClick={() => showDay(date)}
                            >
                              <span>{parseDay(date).getDate()}</span>
                              <span className="calendar-day-markers" aria-hidden="true">
                                {[...new Set(daily.map((entry) => entry.kind))].map((type) => (
                                  <i key={type} className={`calendar-kind-${type}`} />
                                ))}
                              </span>
                            </button>
                            <div className="calendar-day-events">
                              {daily.slice(0, 2).map((entry) => (
                                <button
                                  key={entry.id}
                                  className={`calendar-event calendar-kind-${entry.kind} ${entry.completed ? 'is-complete' : ''}`}
                                  title={`${kindLabels[entry.kind]} : ${entry.title}`}
                                  onClick={() => showDay(date)}
                                >
                                  <Icon
                                    name={
                                      entry.completed
                                        ? 'check'
                                        : entry.kind === 'project'
                                          ? 'projects'
                                          : entry.kind === 'followup'
                                            ? 'clock'
                                            : 'tasks'
                                    }
                                    size={14}
                                  />
                                  <span>
                                    <span className="sr-only">{kindLabels[entry.kind]} : </span>
                                    {entry.title}
                                  </span>
                                </button>
                              ))}
                              {daily.length > 2 && (
                                <button className="calendar-more" onClick={() => showDay(date)}>
                                  + {daily.length - 2} autres
                                </button>
                              )}
                            </div>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <aside
              className="calendar-day-detail"
              aria-label="Échéances du jour sélectionné"
              aria-hidden={!detailsOpen}
              inert={!detailsOpen}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  setDetailsOpen(false)
                  dayButtons.current.get(selected)?.focus({ preventScroll: true })
                }
              }}
            >
              <div className="calendar-detail-inner">
                <header>
                  <div>
                    <span>
                      {parseDay(selected).toLocaleDateString('fr-FR', { weekday: 'long' })}
                    </span>
                    <h3>
                      {parseDay(selected).toLocaleDateString('fr-FR', {
                        day: 'numeric',
                        month: 'long',
                      })}
                    </h3>
                    <p>
                      {selectedEntries.length} échéance{selectedEntries.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <button
                    className="icon-button"
                    aria-label="Fermer les détails du jour"
                    onClick={() => {
                      setDetailsOpen(false)
                      dayButtons.current.get(selected)?.focus({ preventScroll: true })
                    }}
                  >
                    <Icon name="close" size={18} />
                  </button>
                </header>
                <div className="calendar-details-scroll">
                  {selectedEntries.length ? (
                    entryList(selectedEntries)
                  ) : (
                    <p className="calendar-empty-day">Aucune échéance pour cette date.</p>
                  )}
                </div>
                <footer>
                  <button className="button secondary" onClick={() => onCreate(selected)}>
                    <Icon name="plus" size={17} />
                    Ajouter une tâche
                  </button>
                </footer>
              </div>
            </aside>
          </div>
        ) : (
          <div className="calendar-agenda" aria-label="Agenda du mois">
            {inMonth.length ? (
              [...grouped].map(([date, items]) => (
                <section
                  key={date}
                  className={`calendar-agenda-day ${date === today ? 'is-today' : ''}`}
                >
                  <h3>
                    <time dateTime={date}>
                      <strong>{parseDay(date).getDate()}</strong>
                      <span>
                        {parseDay(date).toLocaleDateString('fr-FR', {
                          weekday: 'long',
                          month: 'long',
                        })}
                      </span>
                    </time>
                    {date === today && <span>Aujourd’hui</span>}
                  </h3>
                  {entryList(items)}
                </section>
              ))
            ) : (
              <div className="calendar-agenda-empty">
                <Icon name="calendar" size={32} />
                <h3>Aucune échéance ce mois-ci</h3>
                <p>Les dates renseignées dans tes tâches et projets apparaîtront ici.</p>
              </div>
            )}
          </div>
        )}
        <footer className="calendar-footer">
          <span>
            <i className="calendar-kind-task" />
            Tâches
          </span>
          <span>
            <i className="calendar-kind-project" />
            Projets
          </span>
          <span>
            <i className="calendar-kind-followup" />
            Suivis
          </span>
        </footer>
      </section>
    </>
  )
}
