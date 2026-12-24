import { expect, it } from 'vitest'
import { demoState } from '../../integrations/local/demo'
import { stateSchema } from '../../shared/model'
import { applyAction } from './actions'
it('deletes a task and its active session while preserving other tasks and valid references', () => {
  const state = demoState(),
    id = state.tasks[0].id
  const started = applyAction(
    state,
    { type: 'session.start', taskId: id, sessionId: crypto.randomUUID() },
    new Date().toISOString(),
  )
  const result = applyAction(started, { type: 'task.delete', id }, new Date().toISOString())
  expect(result.tasks).toHaveLength(state.tasks.length - 1)
  expect(result.tasks.some((task) => task.id === id)).toBe(false)
  expect(result.sessions.some((session) => session.taskId === id)).toBe(false)
  expect(started.tasks.some((task) => task.id === id)).toBe(true)
  expect(stateSchema.safeParse(result).success).toBe(true)
})
it('refuses to delete an unknown task', () => {
  expect(() =>
    applyAction(
      demoState(),
      { type: 'task.delete', id: crypto.randomUUID() },
      new Date().toISOString(),
    ),
  ).toThrow('introuvable')
})
