import { describe, expect, it } from 'vitest'
import { demoState } from '../../integrations/local/demo'
import { stateSchema, type PlanningBlock } from '../../shared/model'
import { planningBlockSchema, planningOverlaps } from '../../shared/planning'
import { applyAction } from '../tasks/actions'
import { localDate } from '../tracking/rules'
import { dayBlocks, nextFreeStart, reorderBlocks, replanBlock, saveBlock } from './rules'
const now = '2026-12-24T08:00:00.000Z'
const block = (overrides: Partial<PlanningBlock> = {}): PlanningBlock => ({
  id: crypto.randomUUID(),
  createdAt: now,
  updatedAt: now,
  title: 'Travail',
  kind: 'work',
  taskId: null,
  planningDate: '2026-12-24',
  startTime: '09:00',
  durationMinutes: 30,
  status: 'planned',
  ...overrides,
})
const workspace = () => ({ ...demoState(), mode: 'personal' as const, sessions: [] })
describe('daily planning rules', () => {
  it('separates planning date, slot duration and task deadline without changing task data', () => {
    const state = workspace(),
      task = state.tasks[0]
    task.dueDate = '2027-01-15'
    task.description = 'Une description sans horaires.'
    const before = structuredClone(task)
    const next = applyAction(
      state,
      { type: 'planning.save', block: block({ taskId: task.id, durationMinutes: 90 }) },
      now,
    )
    expect(next.planningBlocks[0].planningDate).toBe('2026-12-24')
    expect(next.planningBlocks[0].durationMinutes).toBe(90)
    expect(next.tasks[0]).toEqual(before)
    expect(state.planningBlocks).toEqual([])
  })
  it('accepts touching slots and rejects overlaps, malformed times and overnight slots', () => {
    const a = block(),
      b = block({ startTime: '09:30', durationMinutes: 15 })
    expect(planningOverlaps([a, b])).toEqual([])
    expect(planningOverlaps([a, { ...b, startTime: '09:29' }])).toHaveLength(1)
    expect(planningOverlaps([a, { ...b, startTime: '09:00', planningDate: '2026-12-25' }])).toEqual(
      [],
    )
    expect(planningBlockSchema.safeParse(block({ startTime: '24:00' })).success).toBe(false)
    expect(
      planningBlockSchema.safeParse(block({ startTime: '23:50', durationMinutes: 15 })).success,
    ).toBe(false)
    expect(
      planningBlockSchema.safeParse(block({ startTime: '23:30', durationMinutes: 30 })).success,
    ).toBe(true)
    const state = workspace()
    state.planningBlocks = [a]
    expect(() => saveBlock(state, block({ startTime: '09:10' }), now)).toThrow('chevauchent')
    expect(state.planningBlocks).toEqual([a])
  })
  it('supports independent breaks, leisure and commitments but validates task references', () => {
    const state = workspace()
    for (const kind of ['break', 'leisure', 'commitment'] as const) {
      expect(saveBlock(state, block({ kind }), now)[0].taskId).toBeNull()
      expect(() => saveBlock(state, block({ kind, taskId: state.tasks[0].id }), now)).toThrow(
        'Seul un créneau',
      )
    }
    expect(() => saveBlock(state, block({ taskId: crypto.randomUUID() }), now)).toThrow(
      'introuvable',
    )
  })
  it('reorders a complete day while preserving durations, gaps and other dates', () => {
    const state = workspace(),
      a = block(),
      b = block({ startTime: '10:00', durationMinutes: 60 }),
      other = block({ planningDate: '2026-12-25' })
    state.planningBlocks = [a, b, other]
    const result = reorderBlocks(state, '2026-12-24', [b.id, a.id], now)
    expect(result.find((item) => item.id === b.id)?.startTime).toBe('09:00')
    expect(result.find((item) => item.id === a.id)?.startTime).toBe('10:30')
    expect(result.find((item) => item.id === a.id)?.durationMinutes).toBe(30)
    expect(result.find((item) => item.id === other.id)).toEqual(other)
    expect(planningOverlaps(result)).toEqual([])
    expect(() => reorderBlocks(state, '2026-12-24', [a.id], now)).toThrow('exactement')
    expect(() => reorderBlocks(state, '2026-12-24', [a.id, a.id], now)).toThrow('exactement')
  })
  it('protects completed time slots during reordering and allows explicit date/time edits', () => {
    const state = workspace(),
      a = block({ status: 'done' }),
      b = block({ startTime: '10:00' })
    state.planningBlocks = [a, b]
    expect(() => reorderBlocks(state, '2026-12-24', [b.id, a.id], now)).toThrow('terminé')
    const edited = saveBlock(
      state,
      {
        ...b,
        planningDate: '2026-12-25',
        startTime: '14:15',
        createdAt: '2020-01-01T00:00:00.000Z',
      },
      now,
    )
    expect(edited.find((item) => item.id === b.id)?.createdAt).toBe(b.createdAt)
    expect(dayBlocks({ ...state, planningBlocks: edited }, '2026-12-25')[0].startTime).toBe('14:15')
  })
  it('replans an interrupted task into a separate record and preserves its initial slot', () => {
    const state = workspace(),
      task = state.tasks[0]
    task.status = 'paused'
    task.dueDate = '2027-01-01'
    const original = block({ taskId: task.id })
    state.planningBlocks = [original]
    const next = applyAction(
      state,
      { type: 'planning.replan', sourceId: original.id, block: block({ taskId: task.id }) },
      now,
    )
    expect(next.planningBlocks).toHaveLength(2)
    expect(next.planningBlocks.find((item) => item.id === original.id)?.status).toBe('interrupted')
    expect(next.tasks[0]).toEqual(task)
    expect(next.planningBlocks.find((item) => item.id !== original.id)?.status).toBe('planned')
    expect(() => replanBlock(state, block(), original.id, now)).toThrow('conserver la tâche')
    expect(() =>
      replanBlock(
        { ...state, planningBlocks: [{ ...original, status: 'done' }] },
        block({ taskId: task.id }),
        original.id,
        now,
      ),
    ).toThrow('ne peut pas')
  })
  it('keeps historical slots when a task is deleted and detaches their task reference', () => {
    const state = workspace(),
      task = state.tasks[0]
    state.planningBlocks = [
      block({ taskId: task.id }),
      block({ taskId: task.id, status: 'done', startTime: '10:00' }),
    ]
    const next = applyAction(state, { type: 'task.delete', id: task.id }, now)
    expect(next.planningBlocks.map((item) => item.taskId)).toEqual([null, null])
    expect(next.planningBlocks.map((item) => item.status)).toEqual(['cancelled', 'done'])
    expect(stateSchema.safeParse(next).success).toBe(true)
  })
  it('marks the actual scheduled block interrupted when its work session is paused', () => {
    const state = workspace(),
      task = state.tasks[0],
      started = new Date('2026-12-24T09:10:00')
    task.status = 'todo'
    state.planningBlocks = [block({ taskId: task.id, planningDate: localDate(started) })]
    const running = applyAction(
      state,
      { type: 'session.start', taskId: task.id, sessionId: crypto.randomUUID() },
      started.toISOString(),
    )
    const paused = applyAction(
      running,
      {
        type: 'session.pause',
        blocked: false,
        interruption: {
          at: started.toISOString(),
          reason: 'Appel',
          completed: '',
          remaining: '',
          nextAction: 'Reprendre la note',
          condition: '',
          checkDate: '',
        },
      },
      new Date(started.getTime() + 60000).toISOString(),
    )
    expect(paused.planningBlocks[0].status).toBe('interrupted')
    expect(paused.tasks[0].dueDate).toBe(task.dueDate)
  })
  it('finds real available time and refuses to silently spill into another day', () => {
    const state = workspace()
    state.planningBlocks = [block({ durationMinutes: 60 })]
    expect(nextFreeStart(state, '2026-12-24', 25)).toBe('10:00')
    expect(nextFreeStart(state, '2026-12-25', 25)).toBe('09:00')
    expect(() => nextFreeStart(state, '2026-12-24', 60, '23:30')).toThrow('autre date')
  })
})
