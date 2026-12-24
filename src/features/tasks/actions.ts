import type { CapState, Task, Project, Interruption } from '../../shared/model'
import type { PlanningBlock } from '../../shared/model'
import { saveBlock, replanBlock, reorderBlocks } from '../planning/rules'
import { timeMinutes } from '../../shared/planning'
import { localDate } from '../tracking/rules'
export type Action =
  | { type: 'task.save'; task: Task }
  | { type: 'project.save'; project: Project }
  | { type: 'task.status'; id: string; status: Task['status'] }
  | { type: 'task.delete'; id: string }
  | { type: 'planning.save'; block: PlanningBlock }
  | { type: 'planning.delete'; id: string }
  | { type: 'planning.reorder'; date: string; orderedIds: string[] }
  | { type: 'planning.replan'; block: PlanningBlock; sourceId: string | null }
  | { type: 'session.start'; taskId: string; sessionId: string }
  | { type: 'session.pause'; interruption: Interruption; blocked: boolean }
  | { type: 'session.finish'; note: string; complete: boolean }
export function applyAction(state: CapState, action: Action, now: string): CapState {
  const next = structuredClone(state)
  const open = next.sessions.find((s) => !s.endedAt)
  function activity(task: Task) {
    task.updatedAt = now
    const p = next.projects.find((p) => p.id === task.projectId)
    if (p) {
      p.lastActivityAt = now
      p.updatedAt = now
    }
  }
  function closeSegment() {
    const p = open?.segments.find((p) => !p.end)
    if (p) p.end = now
  }
  switch (action.type) {
    case 'planning.save':
      next.planningBlocks = saveBlock(next, action.block, now)
      break
    case 'planning.delete':
      next.planningBlocks = next.planningBlocks.filter((block) => block.id !== action.id)
      break
    case 'planning.reorder':
      next.planningBlocks = reorderBlocks(next, action.date, action.orderedIds, now)
      break
    case 'planning.replan':
      next.planningBlocks = replanBlock(next, action.block, action.sourceId, now)
      break
    case 'task.delete': {
      const task = next.tasks.find((t) => t.id === action.id)
      if (!task) throw new Error('Tâche introuvable.')
      activity(task)
      next.tasks = next.tasks.filter((t) => t.id !== action.id)
      next.sessions = next.sessions.filter((session) => session.taskId !== action.id)
      next.planningBlocks = next.planningBlocks.map((block) =>
        block.taskId === action.id
          ? {
              ...block,
              taskId: null,
              status: block.status === 'planned' ? 'cancelled' : block.status,
              updatedAt: now,
            }
          : block,
      )
      break
    }
    case 'task.save': {
      if (
        open?.taskId === action.task.id &&
        action.task.status !== 'active' &&
        action.task.status !== 'paused'
      ) {
        closeSegment()
        open.endedAt = now
        open.updatedAt = now
      }
      const i = next.tasks.findIndex((t) => t.id === action.task.id)
      if (i < 0) next.tasks.push(action.task)
      else next.tasks[i] = { ...action.task, updatedAt: now }
      if (i >= 0 && state.tasks[i].status !== action.task.status) activity(next.tasks[i])
      break
    }
    case 'project.save': {
      const i = next.projects.findIndex((p) => p.id === action.project.id)
      if (i < 0) next.projects.push(action.project)
      else next.projects[i] = { ...action.project, updatedAt: now }
      break
    }
    case 'task.status': {
      const t = next.tasks.find((t) => t.id === action.id)
      if (!t) throw new Error('Tâche introuvable.')
      if (open?.taskId === t.id) {
        closeSegment()
        open.endedAt = now
        open.updatedAt = now
      }
      t.status = action.status
      t.completedAt = action.status === 'done' ? now : null
      activity(t)
      break
    }
    case 'session.start': {
      const t = next.tasks.find((t) => t.id === action.taskId)
      if (!t || ['done', 'cancelled', 'blocked'].includes(t.status))
        throw new Error(
          'Cette tâche ne peut pas démarrer. Modifie son statut si le blocage est levé.',
        )
      if (open && open.taskId !== t.id)
        throw new Error('Termine la session actuelle avant de commencer une autre tâche.')
      if (open) {
        if (!open.segments.some((p) => !p.end)) open.segments.push({ start: now, end: null })
        open.updatedAt = now
      } else
        next.sessions.push({
          id: action.sessionId,
          taskId: t.id,
          startedAt: now,
          endedAt: null,
          createdAt: now,
          updatedAt: now,
          segments: [{ start: now, end: null }],
          note: '',
        })
      t.status = 'active'
      activity(t)
      break
    }
    case 'session.pause': {
      if (!open || !open.segments.some((p) => !p.end)) throw new Error('Aucune session en cours.')
      const t = next.tasks.find((t) => t.id === open.taskId)!
      const started = new Date(open.startedAt)
      const startedMinute = started.getHours() * 60 + started.getMinutes()
      next.planningBlocks = next.planningBlocks.map((block) =>
        block.taskId === t.id &&
        block.status === 'planned' &&
        block.planningDate === localDate(started) &&
        timeMinutes(block.startTime) <= startedMinute &&
        timeMinutes(block.startTime) + block.durationMinutes > startedMinute
          ? { ...block, status: 'interrupted', updatedAt: now }
          : block,
      )
      closeSegment()
      t.status = action.blocked ? 'blocked' : 'paused'
      t.interruptions.push(action.interruption)
      t.nextAction = action.interruption.nextAction
      open.updatedAt = now
      if (action.blocked) open.endedAt = now
      activity(t)
      break
    }
    case 'session.finish': {
      if (!open) throw new Error('Aucune session à terminer.')
      closeSegment()
      open.endedAt = now
      open.updatedAt = now
      open.note = action.note
      const t = next.tasks.find((t) => t.id === open.taskId)!
      t.status = action.complete ? 'done' : 'todo'
      t.completedAt = action.complete ? now : null
      activity(t)
      break
    }
  }
  next.revision++
  return next
}
