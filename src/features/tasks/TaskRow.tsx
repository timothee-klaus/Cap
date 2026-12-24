import { useWorkspace } from '../../app/WorkspaceProvider'
import { Icon } from '../../shared/components/Icon'
import { categories, type Task } from '../../shared/model'
import { isOverdue } from '../tracking/rules'
export function TaskRow({
  task,
  onEdit,
  willLeave = false,
}: {
  task: Task
  onEdit: (task: Task) => void
  willLeave?: boolean
}) {
  const { state, dispatch, completingIds } = useWorkspace()
  const project = state.projects.find((p) => p.id === task.projectId)
  const justCompleted = completingIds.has(task.id)
  const leaving = Boolean(willLeave && justCompleted)
  return (
    <div className={`task-row-shell ${leaving ? 'is-leaving' : ''}`}>
      <div
        className={`task-row ${task.status === 'done' ? 'is-done' : ''} ${justCompleted ? 'just-completed' : ''}`}
      >
        <button
          className="task-check"
          aria-label={task.status === 'done' ? `Rouvrir ${task.title}` : `Terminer ${task.title}`}
          onClick={() =>
            dispatch({
              type: 'task.status',
              id: task.id,
              status: task.status === 'done' ? 'todo' : 'done',
            })
          }
        >
          {task.status === 'done' && <Icon name="check" size={15} animate="draw" />}
        </button>
        <button className="task-title" onClick={() => onEdit(task)}>
          <span>{task.title}</span>
          <small>
            {project?.name ?? categories[task.category]}
            {task.offline && <Icon name="leaf" size={13} />}
            {isOverdue(task) && <em>En retard</em>}
          </small>
        </button>
        <span className="task-estimate">{task.estimate} min</span>
        {!['done', 'cancelled', 'blocked'].includes(task.status) && (
          <button
            className="icon-button"
            onClick={() =>
              dispatch({ type: 'session.start', taskId: task.id, sessionId: crypto.randomUUID() })
            }
            aria-label={`${task.status === 'paused' ? 'Reprendre' : 'Démarrer'} ${task.title}`}
          >
            <Icon name="play" size={16} />
          </button>
        )}
      </div>
    </div>
  )
}
