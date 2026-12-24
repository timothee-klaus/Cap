import { describe, expect, it } from 'vitest'
import { demoState } from '../../integrations/local/demo'
import {
  activeDevelopmentProjects,
  durationInRange,
  inactiveProjects,
  isOverdue,
  priorities,
  projectProgress,
  sessionDuration,
} from './rules'
import { applyAction } from '../tasks/actions'
const at = (time: string) => `2026-12-23T${time}:00.000Z`
describe('work session lifecycle', () => {
  it('excludes a pause, preserves the next action, and resumes the same session', () => {
    let state = demoState()
    const id = state.tasks[0].id
    state = applyAction(
      state,
      { type: 'session.start', taskId: id, sessionId: crypto.randomUUID() },
      at('09:00'),
    )
    state = applyAction(
      state,
      {
        type: 'session.pause',
        blocked: false,
        interruption: {
          at: at('09:25'),
          reason: 'Power cut',
          completed: 'Form',
          remaining: 'Validation',
          nextAction: 'Test validation',
          condition: '',
          checkDate: '',
        },
      },
      at('09:25'),
    )
    expect(state.tasks[0].nextAction).toBe('Test validation')
    expect(state.tasks[0].status).toBe('paused')
    expect(sessionDuration(state.sessions[0], Date.parse(at('10:00')))).toBe(25 * 60000)
    state = applyAction(
      state,
      { type: 'session.start', taskId: id, sessionId: crypto.randomUUID() },
      at('10:00'),
    )
    state = applyAction(
      state,
      { type: 'session.finish', note: 'Validated', complete: true },
      at('10:15'),
    )
    expect(state.sessions).toHaveLength(1)
    expect(state.tasks[0].status).toBe('done')
    expect(sessionDuration(state.sessions[0])).toBe(40 * 60000)
  })
  it('refuses a second simultaneous session', () => {
    const initial = demoState()
    const state = applyAction(
      initial,
      { type: 'session.start', taskId: initial.tasks[0].id, sessionId: crypto.randomUUID() },
      at('09:00'),
    )
    expect(() =>
      applyAction(
        state,
        { type: 'session.start', taskId: state.tasks[1].id, sessionId: crypto.randomUUID() },
        at('09:01'),
      ),
    ).toThrow('Termine la session')
    expect(initial.sessions).toHaveLength(0)
  })
  it('closes a blocked session so another planned activity can start', () => {
    let state = demoState()
    state = applyAction(
      state,
      { type: 'session.start', taskId: state.tasks[0].id, sessionId: crypto.randomUUID() },
      at('09:00'),
    )
    state = applyAction(
      state,
      {
        type: 'session.pause',
        blocked: true,
        interruption: {
          at: at('09:25'),
          reason: 'Dependency',
          completed: '',
          remaining: '',
          nextAction: 'Ask for access',
          condition: 'Access received',
          checkDate: '',
        },
      },
      at('09:25'),
    )
    expect(state.sessions[0].endedAt).toBe(at('09:25'))
    expect(priorities(state).some((t) => t.id === state.tasks[0].id)).toBe(false)
    expect(() =>
      applyAction(
        state,
        { type: 'session.start', taskId: state.tasks[1].id, sessionId: crypto.randomUUID() },
        at('10:00'),
      ),
    ).not.toThrow()
  })
  it('closes a paused session when its task is marked done through editing', () => {
    let state = demoState()
    state = applyAction(
      state,
      { type: 'session.start', taskId: state.tasks[0].id, sessionId: crypto.randomUUID() },
      at('09:00'),
    )
    state = applyAction(
      state,
      { type: 'task.save', task: { ...state.tasks[0], status: 'done', completedAt: at('09:10') } },
      at('09:10'),
    )
    expect(state.sessions[0].endedAt).toBe(at('09:10'))
  })
  it('splits a session spanning midnight into the correct day', () => {
    let state = demoState()
    state = applyAction(
      state,
      { type: 'session.start', taskId: state.tasks[0].id, sessionId: crypto.randomUUID() },
      '2026-12-22T23:45:00.000Z',
    )
    state = applyAction(state, { type: 'session.finish', note: '', complete: false }, at('00:15'))
    expect(
      durationInRange(state.sessions[0], Date.parse(at('00:00')), Date.parse(at('23:59'))),
    ).toBe(15 * 60000)
  })
})
describe('attention and progress', () => {
  it('excludes finished tasks from overdue alerts', () => {
    const task = demoState().tasks[0]
    task.dueDate = '2026-12-20'
    expect(isOverdue(task, '2026-12-23')).toBe(true)
    expect(isOverdue({ ...task, status: 'done' }, '2026-12-23')).toBe(false)
  })
  it('uses completed tasks rather than elapsed time for progress', () => {
    const state = demoState()
    state.tasks[0].status = 'done'
    expect(projectProgress(state.projects[0], state.tasks)).toEqual({
      done: 1,
      total: 2,
      percent: 50,
    })
    state.tasks[3].status = 'cancelled'
    expect(projectProgress(state.projects[0], state.tasks).percent).toBe(100)
    expect(
      projectProgress({ ...state.projects[0], id: crypto.randomUUID() }, state.tasks).percent,
    ).toBe(0)
  })
  it('keeps academic responsibilities outside the development project limit', () => {
    const state = demoState()
    state.projects[2].status = 'active'
    expect(activeDevelopmentProjects(state.projects)).toHaveLength(2)
  })
  it('detects inactive paused and blocked projects after seven days', () => {
    const state = demoState()
    state.projects[0].lastActivityAt = '2026-12-01T00:00:00.000Z'
    state.projects[0].status = 'blocked'
    expect(inactiveProjects(state.projects, Date.parse(at('09:00'))).map((p) => p.id)).toContain(
      state.projects[0].id,
    )
  })
  it('filters offline actions and does not recommend blocked projects', () => {
    const state = demoState()
    state.projects[0].status = 'blocked'
    expect(priorities(state).every((t) => t.projectId !== state.projects[0].id)).toBe(true)
    expect(priorities(state, true).every((t) => t.offline)).toBe(true)
  })
})
