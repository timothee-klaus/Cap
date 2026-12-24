import type { CapState, Category, Project, Task } from '../../shared/model'
import { localDate } from '../tracking/rules'

export type DeadlineKind = 'task' | 'project' | 'followup'
export type Deadline = {
  id: string
  kind: DeadlineKind
  title: string
  date: string
  category: Category
  completed: boolean
  task?: Task
  project?: Project
  context: string
}
export const parseDay = (value: string) => {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day, 12)
}
export function shiftDay(value: string, amount: number) {
  const date = parseDay(value)
  date.setDate(date.getDate() + amount)
  return localDate(date)
}
export function shiftMonth(value: string, amount: number) {
  const date = parseDay(value)
  const day = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + amount)
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  date.setDate(Math.min(day, lastDay))
  return localDate(date)
}
export function monthDays(value: string) {
  const date = parseDay(value)
  date.setDate(1)
  const offset = (date.getDay() + 6) % 7
  const length = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  const start = shiftDay(localDate(date), -offset)
  return Array.from({ length: Math.ceil((offset + length) / 7) * 7 }, (_, i) => shiftDay(start, i))
}
export const kindLabels: Record<DeadlineKind, string> = {
  task: 'Tâche',
  project: 'Projet',
  followup: 'Suivi',
}
export const formatDay = (date: string) =>
  parseDay(date).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

export function collectDeadlines(state: CapState, includeCompleted = false): Deadline[] {
  const entries: Deadline[] = []
  for (const task of state.tasks) {
    const completed = task.status === 'done'
    if (task.status === 'cancelled' || (completed && !includeCompleted)) continue
    const project = state.projects.find((p) => p.id === task.projectId)
    const common = {
      title: task.title,
      category: task.category,
      completed,
      task,
      context: project?.name ?? 'Tâche indépendante',
    }
    if (task.dueDate)
      entries.push({ ...common, id: `task:${task.id}`, kind: 'task', date: task.dueDate })
    const checkDate = task.interruptions.at(-1)?.checkDate
    if (!completed && checkDate && ['paused', 'blocked'].includes(task.status))
      entries.push({
        ...common,
        id: `followup:${task.id}`,
        kind: 'followup',
        date: checkDate,
        context: 'Date de suivi après interruption',
      })
  }
  for (const project of state.projects) {
    const completed = project.status === 'done'
    if (!project.deadline || project.status === 'abandoned' || (completed && !includeCompleted))
      continue
    entries.push({
      id: `project:${project.id}`,
      kind: 'project',
      title: project.name,
      date: project.deadline,
      category: project.category,
      completed,
      project,
      context: project.goal || 'Échéance du projet',
    })
  }
  return entries.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.kind.localeCompare(b.kind) ||
      a.title.localeCompare(b.title, 'fr'),
  )
}
