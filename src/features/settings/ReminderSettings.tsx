import { useState } from 'react'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { useReminderPreferences } from '../tracking/reminderStorage'
import { type ReminderPreferences } from '../tracking/reminders'
import { usePush } from '../../integrations/push/PushProvider'

export function ReminderSettings() {
  const push = usePush()
  const { storageKey } = useWorkspace()
  const { preferences, savePreferences } = useReminderPreferences(storageKey)
  const [message, setMessage] = useState('')
  function save(value: ReminderPreferences) {
    try {
      savePreferences(value)
      setMessage('Préférences enregistrées sur cet appareil.')
    } catch {
      setMessage('Impossible d’enregistrer les préférences. Vérifie le stockage du navigateur.')
    }
  }
  return (
    <section className="panel settings-section" id="reminders">
      <h2>Rappels et sessions</h2>
      <div className="form reminder-settings">
        <label className="check-label">
          <input
            type="checkbox"
            checked={preferences.sessions}
            onChange={(e) => save({ ...preferences, sessions: e.target.checked })}
          />
          Me demander si je travaille toujours
        </label>
        <label>
          Fréquence du rappel de session
          <select
            value={preferences.interval}
            onChange={(e) => save({ ...preferences, interval: Number(e.target.value) })}
          >
            {[15, 25, 45, 60].map((minutes) => (
              <option value={minutes} key={minutes}>
                Toutes les {minutes} minutes
              </option>
            ))}
          </select>
        </label>
        <label className="check-label">
          <input
            type="checkbox"
            checked={preferences.planning}
            onChange={(e) => save({ ...preferences, planning: e.target.checked })}
          />
          Me rappeler le début de mes créneaux
        </label>
        <p className="muted">
          Les rappels dans Cap restent disponibles sans autorisation. Le compteur ne s’arrête pas
          automatiquement.
        </p>
        <div className="background-push-settings">
          <h3>Même quand Cap est fermé</h3>
          <p>
            Reçois les rappels de session et de créneau sur cet appareil, sans garder Cap ouvert.
          </p>
          <button
            className="button primary"
            disabled={push.busy}
            onClick={() => {
              void (push.enabled ? push.deactivate() : push.activate())
            }}
          >
            {push.busy
              ? 'Mise à jour…'
              : push.enabled
                ? 'Désactiver les notifications hors app'
                : 'Activer les notifications hors app'}
          </button>
          {push.enabled && (
            <p role="status">
              Cet appareil est abonné.
              {push.lastSaved
                ? ` Rappels actualisés à ${new Date(push.lastSaved).toLocaleTimeString('fr', { hour: '2-digit', minute: '2-digit' })}.`
                : ''}
            </p>
          )}
          {push.error && (
            <p role="alert">
              {push.error} Les rappels déjà transmis peuvent rester inchangés jusqu’à la prochaine
              connexion.
            </p>
          )}
          <p className="muted">
            Sur iPhone ou iPad, ajoute Cap à l’écran d’accueil, puis active les notifications depuis
            son icône. La livraison dépend aussi de ta connexion et des réglages de concentration de
            l’appareil.
          </p>
        </div>
        {message && <p role="status">{message}</p>}
      </div>
    </section>
  )
}
