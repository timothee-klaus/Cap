import type { CapState } from '../../shared/model'
import { formatDuration, sessionDuration } from '../tracking/rules'
export type ProjectEvent = {
  id: string
  at: string
  title: string
  description: string
  kind: 'project' | 'session' | 'interruption' | 'completed'
}
export function projectActivity(state: CapState, projectId: string): ProjectEvent[] {
  const project = state.projects.find((p) => p.id === projectId)
  if (!project) return []
  const tasks = state.tasks.filter((t) => t.projectId === projectId)
  const events: ProjectEvent[] = [
    {
      id: project.id,
      at: project.createdAt,
      title: 'Projet créé',
      description: project.name,
      kind: 'project',
    },
  ]
  for (const task of tasks) {
    if (task.completedAt)
      events.push({
        id: `${task.id}-done`,
        at: task.completedAt,
        title: 'Tâche terminée',
        description: task.title,
        kind: 'completed',
      })
    task.interruptions.forEach((note, i) =>
      events.push({
        id: `${task.id}-pause-${i}`,
        at: note.at,
        title: `Interruption — ${task.title}`,
        description: note.nextAction ? `À la reprise : ${note.nextAction}` : note.reason || 'Pause sans note de reprise.',
        kind: 'interruption',
      }),
    )
  }
  for (const session of state.sessions.filter((s) => tasks.some((t) => t.id === s.taskId))) {
    const task = tasks.find((t) => t.id === session.taskId)!
    events.push({
      id: session.id,
      at: session.endedAt ?? session.startedAt,
      title: session.endedAt
        ? `Session terminée — ${formatDuration(sessionDuration(session))}`
        : 'Session ouverte',
      description: session.note || task.title,
      kind: 'session',
    })
  }
  return events.sort((a, b) => b.at.localeCompare(a.at))
}
