import type { CapState } from '../../shared/model'
import type { PushJob } from '../../shared/push-contract'
import type { ReminderPreferences } from '../../features/tracking/reminders'

// Calendar values are deliberately resolved on the device in its current timezone.
export function buildPushJobs(
  state: CapState,
  preferences: ReminderPreferences,
  acknowledged: Record<string, number>,
  now = Date.now(),
): PushJob[] {
  const jobs: PushJob[] = []
  const session = state.sessions.find((s) => !s.endedAt)
  const segment = session?.segments.find((p) => !p.end)
  if (preferences.sessions && session && segment) {
    const key = `session:${session.id}:${segment.start}`
    const confirmed = Math.max(Date.parse(segment.start), acknowledged[key] ?? 0)
    const dueAt = confirmed + preferences.interval * 60000
    jobs.push({
      id: `${key}:${confirmed}`,
      dueAt,
      expiresAt: dueAt + 86400000,
      title: 'Tu travailles toujours sur cette tâche ?',
      body: state.tasks.find((t) => t.id === session.taskId)?.title ?? 'Session en cours',
      url: '/',
    })
  }
  if (preferences.planning)
    for (const block of state.planningBlocks) {
      const id = `planning:${block.id}:${block.planningDate}:${block.startTime}`
      if (block.status !== 'planned' || acknowledged[id]) continue
      const dueAt = new Date(`${block.planningDate}T${block.startTime}:00`).getTime()
      const expiresAt = dueAt + Math.min(block.durationMinutes, 15) * 60000
      if (expiresAt <= now) continue
      jobs.push({
        id,
        dueAt,
        expiresAt,
        title: `Créneau de ${block.startTime}`,
        body: block.title,
        url: '/planning',
      })
    }
  if (jobs.length > 1000)
    throw new Error(
      'Plus de 1 000 rappels sont prévus. Réduis le nombre de créneaux pour activer les notifications.',
    )
  return jobs.filter((job) => job.expiresAt > now).sort((a, b) => a.dueAt - b.dueAt)
}
