import { describe, expect, it } from 'vitest'
import { emptyState, demoState } from '../../integrations/local/demo'
import { collectDeadlines, monthDays, shiftDay, shiftMonth } from './dates'

describe('calendar dates and actual workspace deadlines', () => {
  it('starts weeks on Monday and includes leap day without skipping dates', () => {
    const days = monthDays('2028-02-01')
    expect(days[0]).toBe('2028-01-31')
    expect(days).toContain('2028-02-29')
    expect(days.at(-1)).toBe('2028-03-05')
    expect(days).toHaveLength(35)
    expect(new Set(days).size).toBe(days.length)
    expect(monthDays('2026-03-01')).toHaveLength(42)
  })
  it('clamps month changes and keeps local calendar dates across year and daylight-saving boundaries', () => {
    expect(shiftMonth('2026-01-31', 1)).toBe('2026-02-28')
    expect(shiftMonth('2028-01-31', 1)).toBe('2028-02-29')
    expect(shiftMonth('2026-12-24', 1)).toBe('2027-01-24')
    expect(shiftMonth('2027-01-01', -1)).toBe('2026-12-01')
    expect(shiftDay('2026-03-29', 1)).toBe('2026-03-30')
    expect(shiftDay('2026-01-01', -1)).toBe('2025-12-31')
  })
  it('uses deadlines and latest follow-up, excludes cancelled records and keeps completed records optional', () => {
    const state = demoState()
    state.tasks = state.tasks.slice(0, 2)
    state.sessions = []
    state.projects.forEach((project) => {
      project.deadline = ''
    })
    state.tasks[0].status = 'paused'
    state.tasks[0].dueDate = '2026-12-25'
    state.tasks[0].interruptions = ['2026-12-23', '2026-12-24'].map((checkDate) => ({
      at: '2026-12-22T12:00:00.000Z',
      reason: '',
      completed: '',
      remaining: '',
      nextAction: 'Relire',
      condition: '',
      checkDate,
    }))
    state.tasks[1].status = 'done'
    state.tasks[1].dueDate = '2026-12-23'
    state.projects[0].deadline = '2026-12-26'
    expect(collectDeadlines(state).map((entry) => [entry.kind, entry.date])).toEqual([
      ['followup', '2026-12-24'],
      ['task', '2026-12-25'],
      ['project', '2026-12-26'],
    ])
    expect(collectDeadlines(state, true)).toHaveLength(4)
    state.tasks[0].status = 'cancelled'
    state.projects[0].status = 'abandoned'
    expect(collectDeadlines(state)).toEqual([])
  })
  it('does not invent events for an empty workspace or undated records', () => {
    expect(collectDeadlines(emptyState())).toEqual([])
    const state = demoState()
    state.projects.forEach((project) => {
      project.deadline = ''
    })
    state.tasks.forEach((task) => {
      task.dueDate = ''
      task.interruptions = []
    })
    expect(collectDeadlines(state)).toEqual([])
  })
})
