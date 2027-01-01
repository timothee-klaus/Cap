import { describe, expect, it } from 'vitest'
import { demoState } from '../../integrations/local/demo'
import { stateSchema } from '../../shared/model'
import { applyAction } from '../tasks/actions'
import { localDate, priorities, recentProjects, recentTasks, sessionDuration } from './rules'
import { defaultReminders, pendingReminders } from './reminders'
import { decodeWorkspace, encodeWorkspace } from '../../integrations/google/format'

const at = (time: string) => `2026-12-31T${time}:00.000Z`
function started() {
  const initial = demoState()
  initial.sessions = []
  return applyAction(
    initial,
    { type: 'session.start', taskId: initial.tasks[1].id, sessionId: crypto.randomUUID() },
    at('09:00'),
  )
}
function pause(state = started(), nextAction = '') {
  return applyAction(
    state,
    {
      type: 'session.pause',
      blocked: false,
      interruption: {
        at: at('09:20'),
        reason: '',
        completed: '',
        remaining: '',
        nextAction,
        condition: '',
        checkDate: '',
      },
    },
    at('09:20'),
  )
}
describe('activity drives the next action', () => {
  it('puts the paused task first even ahead of old urgent tasks and preserves a note-free pause through Sheets', () => {
    const state = pause()
    expect(priorities(state)[0].id).toBe(state.tasks[1].id)
    expect(stateSchema.safeParse(state).success).toBe(true)
    const decoded = decodeWorkspace(encodeWorkspace(state, 'r1', at('09:20'))).state
    expect(decoded.tasks[1].interruptions[0].nextAction).toBe('')
    expect(sessionDuration(decoded.sessions[0], Date.parse(at('12:00')))).toBe(20 * 60000)
  })
  it('allows switching away from a paused task while retaining its history and ranks active work first', () => {
    const state = pause()
    const next = applyAction(
      state,
      { type: 'session.start', taskId: state.tasks[0].id, sessionId: crypto.randomUUID() },
      at('10:00'),
    )
    expect(next.sessions[0].endedAt).toBe(at('09:20'))
    expect(next.tasks[1].status).toBe('paused')
    expect(recentTasks(next)[0].id).toBe(state.tasks[0].id)
    expect(stateSchema.safeParse(next).success).toBe(true)
    expect(() =>
      applyAction(
        next,
        { type: 'session.start', taskId: next.tasks[1].id, sessionId: crypto.randomUUID() },
        at('10:01'),
      ),
    ).toThrow()
  })
  it('uses real task work when project timestamps have not been maintained externally', () => {
    const state = started()
    state.projects.forEach((p) => {
      p.lastActivityAt = '2020-01-01T00:00:00.000Z'
    })
    expect(recentProjects(state)[0].id).toBe(state.tasks[1].projectId)
    const snapshot = state.projects.map((p) => p.id)
    recentProjects(state)
    expect(state.projects.map((p) => p.id)).toEqual(snapshot)
  })
})
describe('honest recorded time', () => {
  it('trims the tail across segments, retains pauses and synchronizes the correction', () => {
    let state = pause()
    state = applyAction(
      state,
      { type: 'session.start', taskId: state.tasks[1].id, sessionId: crypto.randomUUID() },
      at('10:00'),
    )
    state = applyAction(
      state,
      { type: 'session.correct', sessionId: state.sessions[0].id, durationMinutes: 25 },
      at('11:00'),
    )
    expect(state.sessions[0].segments).toEqual([
      { start: at('09:00'), end: at('09:20') },
      { start: at('10:00'), end: at('10:05') },
    ])
    expect(state.tasks[1].status).toBe('paused')
    expect(sessionDuration(state.sessions[0], Date.parse(at('14:00')))).toBe(25 * 60000)
    expect(stateSchema.safeParse(state).success).toBe(true)
    expect(decodeWorkspace(encodeWorkspace(state, 'r2', at('11:00'))).state.sessions[0]).toEqual(
      state.sessions[0],
    )
    state = applyAction(
      state,
      { type: 'session.start', taskId: state.tasks[1].id, sessionId: crypto.randomUUID() },
      at('11:10'),
    )
    expect(sessionDuration(state.sessions[0], Date.parse(at('11:15')))).toBe(30 * 60000)
  })
  it('corrects an ended session without reopening its completed task; allows zero and rejects invalid increases', () => {
    let state = applyAction(
      started(),
      { type: 'session.finish', complete: true, note: 'Fini' },
      at('10:00'),
    )
    const id = state.sessions[0].id
    for (const durationMinutes of [-1, 61, 1.5, NaN])
      expect(() =>
        applyAction(
          state,
          { type: 'session.correct', sessionId: id, durationMinutes },
          at('11:00'),
        ),
      ).toThrow()
    state = applyAction(
      state,
      { type: 'session.correct', sessionId: id, durationMinutes: 0 },
      at('11:00'),
    )
    expect(state.tasks[1].status).toBe('done')
    expect(state.sessions[0].endedAt).toBe(at('10:00'))
    expect(state.sessions[0].note).toContain('Fini')
    expect(sessionDuration(state.sessions[0])).toBe(0)
    expect(stateSchema.safeParse(state).success).toBe(true)
  })
})
describe('reminders without inventing inactivity', () => {
  it('waits for the chosen continuous interval, renews after confirmation, and stops during pauses', () => {
    const state = started()
    expect(pendingReminders(state, defaultReminders, {}, Date.parse(at('09:24')))).toEqual([])
    const reminder = pendingReminders(state, defaultReminders, {}, Date.parse(at('09:25')))[0]
    expect(reminder.sessionId).toBe(state.sessions[0].id)
    const ack = { [reminder.key]: Date.parse(at('09:25')) }
    expect(pendingReminders(state, defaultReminders, ack, Date.parse(at('09:49')))).toEqual([])
    expect(pendingReminders(state, defaultReminders, ack, Date.parse(at('09:50')))).toHaveLength(1)
    expect(pendingReminders(pause(state), defaultReminders, {}, Date.parse(at('12:00')))).toEqual(
      [],
    )
    expect(
      pendingReminders(
        state,
        { ...defaultReminders, sessions: false },
        {},
        Date.parse(at('12:00')),
      ),
    ).toEqual([])
    expect(state.sessions[0].segments[0].end).toBeNull()
  })
  it('reminds only for actual current slots, not flexible task deadlines or stale/moved/cancelled slots', () => {
    const state = demoState()
    state.sessions = []
    const date = new Date(2026, 11, 31, 10, 0)
    state.tasks[0].dueDate = localDate(date)
    expect(pendingReminders(state, defaultReminders, {}, +date)).toEqual([])
    state.planningBlocks = [
      {
        id: crypto.randomUUID(),
        createdAt: at('08:00'),
        updatedAt: at('08:00'),
        title: 'Lecture',
        kind: 'leisure',
        taskId: null,
        planningDate: localDate(date),
        startTime: '10:00',
        durationMinutes: 30,
        status: 'planned',
      },
    ]
    const notice = pendingReminders(state, defaultReminders, {}, +date)[0]
    expect(notice.body).toBe('Lecture')
    expect(pendingReminders(state, defaultReminders, { [notice.key]: +date }, +date)).toEqual([])
    expect(pendingReminders(state, defaultReminders, {}, +date + 16 * 60000)).toEqual([])
    state.planningBlocks[0].status = 'cancelled'
    expect(pendingReminders(state, defaultReminders, {}, +date)).toEqual([])
  })
})
