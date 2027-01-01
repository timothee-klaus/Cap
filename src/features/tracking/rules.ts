import type { CapState, Task, WorkSession, Project } from '../../shared/model'
export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const isPending = (t: Task) => !['done', 'cancelled'].includes(t.status)
export const isOverdue = (t: Task, today = localDate()) =>
  isPending(t) && !!t.dueDate && t.dueDate < today
export const sessionDuration = (s: WorkSession, now = Date.now()) =>
  s.segments.reduce(
    (n, p) => n + Math.max(0, (p.end ? Date.parse(p.end) : now) - Date.parse(p.start)),
    0,
  )
export const durationInRange = (s: WorkSession, start: number, end: number, now = Date.now()) =>
  s.segments.reduce(
    (n, p) =>
      n +
      Math.max(
        0,
        Math.min(p.end ? Date.parse(p.end) : now, end) - Math.max(Date.parse(p.start), start),
      ),
    0,
  )
export const formatDuration = (ms: number) => {
  const m = Math.floor(ms / 60000)
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`
}
export const formatClock = (ms: number) => {
  const s = Math.floor(ms / 1000)
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
// A session is evidence of work; editing a title alone is not.
export function taskActivity(state: CapState, task: Task) {
  return Math.max(
    0,
    ...state.sessions
      .filter((s) => s.taskId === task.id)
      .flatMap((s) =>
        s.segments.flatMap((p) => [Date.parse(p.start), ...(p.end ? [Date.parse(p.end)] : [])]),
      ),
  )
}
export function recentTasks(state: CapState) {
  const open = state.sessions.find((s) => !s.endedAt)
  const rank = (t: Task) =>
    t.id === open?.taskId ? 0 : t.status === 'paused' ? 1 : t.status === 'active' ? 2 : 3
  return [...state.tasks].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      taskActivity(state, b) - taskActivity(state, a) ||
      Number(isOverdue(b)) - Number(isOverdue(a)) ||
      a.priority - b.priority ||
      (a.dueDate || '9999').localeCompare(b.dueDate || '9999') ||
      b.createdAt.localeCompare(a.createdAt) ||
      a.id.localeCompare(b.id),
  )
}
export function recentProjects(state: CapState) {
  const latest = (p: Project) =>
    Math.max(
      Date.parse(p.lastActivityAt),
      ...state.tasks.filter((t) => t.projectId === p.id).map((t) => taskActivity(state, t)),
    )
  return [...state.projects].sort(
    (a, b) => latest(b) - latest(a) || a.name.localeCompare(b.name, 'fr'),
  )
}
export function priorities(state: CapState, offlineOnly = false) {
  return recentTasks(state).filter(
    (t) =>
      ['todo', 'active', 'paused'].includes(t.status) &&
      (!offlineOnly || t.offline) &&
      (!t.projectId ||
        !['blocked', 'paused', 'done', 'abandoned', 'considering'].includes(
          state.projects.find((p) => p.id === t.projectId)?.status ?? '',
        )),
  )
}
export const priorityReason = (t: Task) =>
  isOverdue(t)
    ? 'Son échéance est dépassée. Un petit pas pour débloquer la suite.'
    : t.status === 'paused'
      ? 'Tu as déjà commencé. Ta note de reprise t’aide à retrouver le fil.'
      : t.priority === 1
        ? 'Tu l’as définie comme prioritaire. Avance sur ce qui compte pour toi.'
        : 'Une action disponible, choisie selon ta priorité et son échéance.'
export function projectProgress(p: Project, tasks: Task[]) {
  const all = tasks.filter((t) => t.projectId === p.id && t.status !== 'cancelled')
  const done = all.filter((t) => t.status === 'done').length
  return {
    done,
    total: all.length,
    percent: all.length ? Math.round((done / all.length) * 100) : 0,
  }
}
export const inactiveProjects = (projects: Project[], now = Date.now()) =>
  projects.filter(
    (p) =>
      ['active', 'paused', 'blocked'].includes(p.status) &&
      now - Date.parse(p.lastActivityAt) >= 7 * 86400000,
  )
export const activeDevelopmentProjects = (projects: Project[]) =>
  projects.filter((p) => p.status === 'active' && ['professional', 'personal'].includes(p.category))
export function weekActivity(state: CapState, now = new Date()) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i)
    const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
    return {
      date: localDate(d),
      label: d.toLocaleDateString('fr', { weekday: 'short' }),
      duration: state.sessions.reduce((n, s) => n + durationInRange(s, +d, +end, +now), 0),
    }
  })
}
