import type { CapState } from '../../shared/model'
import { localDate } from './rules'
import { timeMinutes } from '../../shared/planning'

export type ReminderPreferences = {
  interval: number
  sessions: boolean
  planning: boolean
  system: boolean
}
export const defaultReminders: ReminderPreferences = {
  interval: 25,
  sessions: true,
  planning: true,
  system: false,
}
export type Reminder = { key: string; title: string; body: string; sessionId?: string }
export function pendingReminders(
  state: CapState,
  preferences: ReminderPreferences,
  acknowledged: Record<string, number>,
  now: number,
): Reminder[] {
  const reminders: Reminder[] = []
  const session = state.sessions.find((s) => !s.endedAt)
  const segment = session?.segments.find((p) => !p.end)
  if (preferences.sessions && session && segment) {
    const key = `session:${session.id}:${segment.start}`
    const confirmedAt = Math.max(Date.parse(segment.start), acknowledged[key] ?? 0)
    if (now - confirmedAt >= preferences.interval * 60000)
      reminders.push({
        key,
        sessionId: session.id,
        title: 'Tu travailles toujours sur cette tâche ?',
        body: state.tasks.find((t) => t.id === session.taskId)?.title ?? 'Session en cours',
      })
  }
  if (preferences.planning) {
    const date = new Date(now)
    const minute = date.getHours() * 60 + date.getMinutes()
    for (const block of state.planningBlocks
      .filter((b) => b.status === 'planned' && b.planningDate === localDate(date))
      .sort((a, b) => a.startTime.localeCompare(b.startTime))) {
      const key = `planning:${block.id}:${block.planningDate}:${block.startTime}`
      const elapsed = minute - timeMinutes(block.startTime)
      if (elapsed >= 0 && elapsed < Math.min(15, block.durationMinutes) && !acknowledged[key])
        reminders.push({ key, title: `Créneau de ${block.startTime}`, body: block.title })
    }
  }
  return reminders
}

export function notificationSupported() {
  return typeof Notification !== 'undefined' && window.isSecureContext
}
export async function sendSystemReminder(reminder: Reminder) {
  if (!notificationSupported() || Notification.permission !== 'granted') return
  const options = { body: reminder.body, tag: `cap:${reminder.key}` }
  if ('serviceWorker' in navigator) {
    await navigator.serviceWorker.register('/notifications-sw.js')
    const registration = await navigator.serviceWorker.ready
    await registration.showNotification(reminder.title, options)
  } else {
    const notification = new Notification(reminder.title, options)
    notification.onclick = () => {
      window.focus()
      notification.close()
    }
  }
}
