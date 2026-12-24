import { useWorkspace } from '../../app/WorkspaceProvider'
import { Icon } from '../../shared/components/Icon'
export function ActionToast() {
  const { toast, dispatch, dismissToast } = useWorkspace()
  if (!toast) return null
  return (
    <aside
      key={toast.id}
      className={`action-toast ${toast.tone ?? 'info'}`}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      aria-label="Confirmation"
    >
      <span className="toast-icon" aria-hidden="true">
        <Icon name={toast.icon} size={17} animate={toast.icon === 'check' ? 'draw' : 'pop'} />
      </span>
      <span className="toast-message">{toast.message}</span>
      {toast.undoAction && (
        <button
          type="button"
          className="toast-undo"
          onClick={() => {
            const action = toast.undoAction!
            dismissToast()
            dispatch(action)
          }}
        >
          Annuler
        </button>
      )}
      <button
        type="button"
        className="icon-button toast-close"
        aria-label="Fermer la notification"
        onClick={dismissToast}
      >
        <Icon name="close" size={16} />
      </button>
    </aside>
  )
}
