import { useSyncExternalStore } from 'react'
import { defaultReminders, type ReminderPreferences } from './reminders'

const eventName = 'cap-reminders-changed'
const subscribe = (callback: () => void) => {
  window.addEventListener(eventName, callback)
  window.addEventListener('storage', callback)
  return () => {
    window.removeEventListener(eventName, callback)
    window.removeEventListener('storage', callback)
  }
}
function read(key: string) {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}
function write(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value))
  window.dispatchEvent(new Event(eventName))
}
export function useReminderPreferences(storageKey: string) {
  const key = `${storageKey}:reminders`
  const raw = useSyncExternalStore(subscribe, () => read(key))
  let preferences = defaultReminders
  try {
    const saved = JSON.parse(raw)
    if (
      [15, 25, 45, 60].includes(saved.interval) &&
      ['sessions', 'planning', 'system'].every((k) => typeof saved[k] === 'boolean')
    )
      preferences = saved
  } catch {
    /* Keep usable defaults if browser preferences are unavailable. */
  }
  return { preferences, savePreferences: (value: ReminderPreferences) => write(key, value) }
}
export function useReminderAcknowledgements(storageKey: string) {
  const key = `${storageKey}:reminder-acknowledgements`
  const raw = useSyncExternalStore(subscribe, () => read(key))
  let acknowledged: Record<string, number> = {}
  try {
    const value: unknown = JSON.parse(raw)
    if (value && typeof value === 'object' && !Array.isArray(value))
      acknowledged = Object.fromEntries(
        Object.entries(value).filter(([, at]) => typeof at === 'number' && Number.isFinite(at)),
      )
  } catch {
    /* No acknowledgements yet. */
  }
  return {
    acknowledged,
    acknowledge: (id: string, now = Date.now()) => {
      // Keep at most a month of receipts; these are device preferences, not workspace data.
      const recent = Object.fromEntries(
        Object.entries(acknowledged).filter(([, at]) => now - at < 31 * 86400000),
      )
      write(key, { ...recent, [id]: now })
    },
  }
}
