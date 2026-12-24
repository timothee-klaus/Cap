import { useState, type FormEvent } from 'react'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { Modal } from '../../shared/components/Modal'
import { Icon } from '../../shared/components/Icon'
import type { PlanningBlock } from '../../shared/model'
import { planningKinds } from '../../shared/planning'
import { nextFreeStart, replanBlock, saveBlock } from './rules'

export type PlanningDraft = {
  block?: PlanningBlock
  taskId?: string
  date: string
  startTime?: string
  durationMinutes?: number
  mode?: 'create' | 'edit' | 'replan'
}
export function PlanningBlockForm({
  draft,
  onClose,
}: {
  draft: PlanningDraft
  onClose: () => void
}) {
  const { state, dispatch } = useWorkspace()
  const original = draft.block
  const mode = draft.mode ?? 'create'
  const initialTask = state.tasks.find((task) => task.id === (draft.taskId ?? original?.taskId))
  const [title, setTitle] = useState(original?.title ?? initialTask?.title ?? '')
  const [kind, setKind] = useState<PlanningBlock['kind']>(original?.kind ?? 'work')
  const [taskId, setTaskId] = useState(initialTask?.id ?? '')
  const [date, setDate] = useState(mode === 'edit' ? original!.planningDate : draft.date)
  const [duration, setDuration] = useState(
    draft.durationMinutes ?? original?.durationMinutes ?? initialTask?.estimate ?? 25,
  )
  const [start, setStart] = useState(() => {
    if (mode === 'edit') return original!.startTime
    if (draft.startTime) return draft.startTime
    try {
      return nextFreeStart(
        {
          ...state,
          planningBlocks: state.planningBlocks.filter(
            (block) => mode !== 'replan' || block.id !== original?.id,
          ),
        },
        draft.date,
        original?.durationMinutes ?? initialTask?.estimate ?? 25,
      )
    } catch {
      return '09:00'
    }
  })
  const [status, setStatus] = useState<PlanningBlock['status']>(
    mode === 'edit' ? original!.status : 'planned',
  )
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const task = state.tasks.find((item) => item.id === taskId)
  function submit(event: FormEvent) {
    event.preventDefault()
    const now = new Date().toISOString()
    const block: PlanningBlock = {
      id: mode === 'edit' ? original!.id : crypto.randomUUID(),
      createdAt: mode === 'edit' ? original!.createdAt : now,
      updatedAt: now,
      title,
      kind,
      taskId: kind === 'work' && taskId ? taskId : null,
      planningDate: date,
      startTime: start,
      durationMinutes: duration,
      status,
    }
    try {
      if (mode === 'replan') replanBlock(state, block, original?.id ?? null, now)
      else saveBlock(state, block, now)
      const saved = dispatch(
        mode === 'replan'
          ? { type: 'planning.replan', block, sourceId: original?.id ?? null }
          : { type: 'planning.save', block },
      )
      if (saved) onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ce créneau ne peut pas être enregistré.')
    }
  }
  return (
    <Modal
      title={
        deleting
          ? 'Supprimer ce créneau ?'
          : mode === 'edit'
            ? 'Modifier le créneau'
            : mode === 'replan'
              ? 'Replanifier'
              : 'Ajouter un créneau'
      }
      onClose={onClose}
      className="planning-form-modal"
    >
      {deleting ? (
        <>
          <p>
            Le créneau « {original?.title} » sera supprimé. La tâche associée et ses sessions de
            travail sont conservées.
          </p>
          <div className="form-actions">
            <button className="button secondary" onClick={() => setDeleting(false)}>
              Annuler
            </button>
            <button
              className="button danger"
              onClick={() => {
                if (dispatch({ type: 'planning.delete', id: original!.id })) onClose()
              }}
            >
              Supprimer le créneau
            </button>
          </div>
        </>
      ) : (
        <form className="form planning-form" onSubmit={submit}>
          <label>
            Titre du créneau
            <input
              autoFocus
              required
              maxLength={180}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Sur quoi porte ce moment ?"
            />
          </label>
          <div className="planning-form-grid">
            <label>
              Type de créneau
              <select
                value={kind}
                disabled={mode === 'replan' && !!original}
                onChange={(event) => {
                  setKind(event.target.value as PlanningBlock['kind'])
                  if (event.target.value !== 'work') {
                    setTaskId('')
                    if (!title) setTitle(planningKinds[event.target.value as PlanningBlock['kind']])
                  }
                }}
              >
                {Object.entries(planningKinds).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Date de planification
              <input
                type="date"
                required
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>
          </div>
          {kind === 'work' && (
            <label>
              Tâche associée
              <select
                value={taskId}
                disabled={mode === 'replan' && !!original}
                onChange={(event) => {
                  const next = state.tasks.find((item) => item.id === event.target.value)
                  if (!title || title === task?.title) setTitle(next?.title ?? '')
                  setTaskId(event.target.value)
                }}
              >
                <option value="">Aucune — travail indépendant</option>
                {state.tasks
                  .filter(
                    (item) => !['done', 'cancelled'].includes(item.status) || item.id === taskId,
                  )
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {task && (
            <p className="planning-due-note">
              Échéance de la tâche :{' '}
              {task.dueDate
                ? new Date(`${task.dueDate}T12:00:00`).toLocaleDateString('fr-FR')
                : 'aucune'}
              . Cette date reste inchangée.
            </p>
          )}
          <div className="planning-form-grid">
            <label>
              Heure de début
              <input
                type="time"
                required
                value={start}
                onChange={(event) => setStart(event.target.value)}
              />
            </label>
            <label>
              Durée du créneau (min)
              <input
                type="number"
                required
                min={5}
                max={1440}
                step={1}
                value={duration}
                onChange={(event) => setDuration(Number(event.target.value))}
              />
            </label>
          </div>
          {mode === 'edit' && (
            <label>
              État du créneau
              <select
                value={status}
                onChange={(event) => setStatus(event.target.value as PlanningBlock['status'])}
              >
                <option value="planned">Prévu</option>
                <option value="done">Terminé</option>
                <option value="interrupted">Interrompu</option>
                <option value="cancelled">Annulé</option>
              </select>
            </label>
          )}
          {mode === 'replan' && original && (
            <p className="planning-due-note">
              Le créneau initial reste dans l’historique comme interrompu.
            </p>
          )}
          {error && (
            <p className="warning-text" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            {mode === 'edit' && (
              <button
                type="button"
                className="text-button planning-remove"
                onClick={() => setDeleting(true)}
              >
                <Icon name="trash" size={17} />
                Supprimer
              </button>
            )}
            <button type="button" className="button secondary" onClick={onClose}>
              Annuler
            </button>
            <button type="submit" className="button primary">
              {mode === 'replan' ? 'Enregistrer la replanification' : 'Enregistrer le créneau'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
