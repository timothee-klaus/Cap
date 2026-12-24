import { expect, it } from 'vitest'
import { demoState } from '../../integrations/local/demo'
import { applyAction } from '../tasks/actions'
import { projectActivity } from './activity'
it('shows recorded pauses, work and completion without mixing projects', () => {
  let state = demoState()
  const task = state.tasks[0]
  state = applyAction(
    state,
    { type: 'session.start', taskId: task.id, sessionId: crypto.randomUUID() },
    '2026-12-23T09:00:00.000Z',
  )
  state = applyAction(
    state,
    {
      type: 'session.pause',
      blocked: false,
      interruption: {
        at: '2026-12-23T09:10:00.000Z',
        reason: 'Imprévu',
        nextAction: 'Tester le formulaire',
        completed: 'Interface',
        remaining: 'Validation',
        condition: '',
        checkDate: '',
      },
    },
    '2026-12-23T09:10:00.000Z',
  )
  state = applyAction(
    state,
    { type: 'session.start', taskId: task.id, sessionId: crypto.randomUUID() },
    '2026-12-23T09:30:00.000Z',
  )
  state = applyAction(
    state,
    { type: 'session.finish', note: 'Validation testée', complete: true },
    '2026-12-23T09:40:00.000Z',
  )
  const events = projectActivity(state, state.projects[0].id)
  expect(events.find((e) => e.kind === 'interruption')?.description).toContain(
    'Tester le formulaire',
  )
  expect(events.find((e) => e.kind === 'completed')?.description).toBe(task.title)
  expect(events.find((e) => e.kind === 'session')?.title).toBe('Session terminée — 20 min')
  expect(projectActivity(state, state.projects[2].id)).toHaveLength(1)
})
