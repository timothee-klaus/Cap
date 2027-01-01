import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { Icon } from '../../shared/components/Icon'
import { pendingReminders } from './reminders'
import { useReminderAcknowledgements, useReminderPreferences } from './reminderStorage'

export function ProductivityReminders({ scope }: { scope: 'session' | 'planning' }) {
  const { state, storageKey, notify } = useWorkspace()
  const { preferences } = useReminderPreferences(storageKey)
  const { acknowledged, acknowledge } = useReminderAcknowledgements(storageKey)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const update = () => setNow(Date.now())
    const timer = window.setInterval(update, 15000)
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  const reminder = pendingReminders(state, preferences, acknowledged, now).find((item) =>
    scope === 'session' ? !!item.sessionId : !item.sessionId,
  )
  function dismiss() {
    if (!reminder) return
    try {
      acknowledge(reminder.key)
    } catch {
      notify({
        message: 'Le navigateur ne peut pas enregistrer ce rappel. Vérifie le stockage local.',
        icon: 'flag',
        tone: 'warning',
      })
    }
  }
  if (!reminder) return null
  if (scope === 'session')
    return (
      <section className="session-check-in" aria-label="Rappel de Cap">
        <div role="status">
          <strong>{reminder.title}</strong>
        </div>
        <button className="text-button" onClick={dismiss}>
          Je continue
        </button>
      </section>
    )
  return (
    <section className="productivity-reminder" aria-label="Rappel de Cap">
      <Icon name="clock" size={24} />
      <div className="reminder-copy" role="status">
        <h2>{reminder.title}</h2>
        <p>{reminder.body}</p>
      </div>
      <div className="reminder-actions">
        <Link className="button secondary" to="/planning" onClick={dismiss}>
          Voir le planning
        </Link>
        <button className="text-button" onClick={dismiss}>
          C’est noté
        </button>
      </div>
    </section>
  )
}
