import { describe, expect, it } from 'vitest'
import { createLocalStorage, STORAGE_KEY } from './storage'
import { demoState } from './demo'
import { applyAction } from '../../features/tasks/actions'
import { sessionDuration } from '../../features/tracking/rules'
import { stateSchema } from '../../shared/model'
describe('local persistence', () => {
  it('retains an active session after reload and computes its time from timestamps', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(demoState()))
    const storage = createLocalStorage(localStorage)
    const state = storage.read()
    const start = '2026-12-23T09:00:00.000Z'
    const next = applyAction(
      state,
      { type: 'session.start', taskId: state.tasks[0].id, sessionId: crypto.randomUUID() },
      start,
    )
    storage.write(next, state.revision)
    const reloaded = createLocalStorage(localStorage).read()
    expect(reloaded).toEqual(next)
    expect(sessionDuration(reloaded.sessions[0], Date.parse('2026-12-23T09:12:00.000Z'))).toBe(
      12 * 60000,
    )
  })
  it('reports quota errors without pretending data was saved', () => {
    const storage = createLocalStorage({
      getItem: () => null,
      setItem: () => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError')
      },
    })
    expect(() => storage.write(demoState(), 0)).toThrow('Quota exceeded')
  })
  it('preserves corrupted data instead of resetting it', () => {
    localStorage.setItem(STORAGE_KEY, '{broken')
    expect(() => createLocalStorage(localStorage).read()).toThrow()
    expect(localStorage.getItem(STORAGE_KEY)).toBe('{broken')
  })
  it('rejects a stale write from another tab', () => {
    const storage = createLocalStorage(localStorage)
    const initial = storage.read()
    storage.write({ ...initial, revision: 1 }, 0)
    expect(() => storage.write({ ...initial, revision: 2 }, 0)).toThrow('autre onglet')
    expect(storage.read().revision).toBe(1)
  })
  it('rejects invalid imports and dangling references', () => {
    const state = demoState()
    state.tasks[0].projectId = crypto.randomUUID()
    expect(stateSchema.safeParse(state).success).toBe(false)
    expect(stateSchema.safeParse({ version: 999 }).success).toBe(false)
  })
})
