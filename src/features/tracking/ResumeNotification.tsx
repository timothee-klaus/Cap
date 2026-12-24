import { useWorkspace } from '../../app/WorkspaceProvider'
import { Icon } from '../../shared/components/Icon'
export function ResumeNotification() {
  const { resumeNotice, dismissResumeNotice } = useWorkspace()
  if (!resumeNotice) return null
  return (
    <aside
      className="resume-notification"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      aria-label="Rappel de reprise"
    >
      <div className="resume-notification-header">
        <div>
          <span className="resume-notification-label">À la reprise</span>
          <strong>{resumeNotice.title}</strong>
        </div>
        <button
          className="icon-button"
          aria-label="Fermer le rappel de reprise"
          onClick={dismissResumeNotice}
        >
          <Icon name="close" size={18} />
        </button>
      </div>
      <p>{resumeNotice.nextAction}</p>
    </aside>
  )
}
