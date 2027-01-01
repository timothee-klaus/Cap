import { useState } from 'react'
import { useWorkspace } from '../../app/WorkspaceProvider'
import type { WorkSession } from '../../shared/model'
import { Modal } from '../../shared/components/Modal'
import { formatDuration, sessionDuration } from './rules'

export function SessionCorrection({
  session,
  onClose,
}: {
  session: WorkSession
  onClose: () => void
}) {
  const { dispatch } = useWorkspace()
  const maximum = Math.floor(sessionDuration(session) / 60000)
  const [minutes, setMinutes] = useState(String(maximum))
  return (
    <Modal title="Corriger le temps de travail" onClose={onClose}>
      <p>
        Temps enregistré : {formatDuration(sessionDuration(session))}. Indique le temps réellement
        travaillé.
      </p>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault()
          if (
            dispatch({
              type: 'session.correct',
              sessionId: session.id,
              durationMinutes: Number(minutes),
            })
          )
            onClose()
        }}
      >
        <label>
          Temps réellement travaillé (minutes)
          <input
            autoFocus
            type="number"
            min="0"
            max={maximum}
            step="1"
            required
            value={minutes}
            onChange={(event) => setMinutes(event.target.value)}
          />
        </label>
        <p className="muted">
          Le temps en trop sera retiré de la fin de la session. Les pauses restent exclues.
          {!session.endedAt && ' La session sera mise en pause.'}
        </p>
        <div className="form-actions">
          <button type="button" className="button secondary" onClick={onClose}>
            Annuler
          </button>
          <button className="button primary" type="submit">
            Corriger le temps
          </button>
        </div>
      </form>
    </Modal>
  )
}
