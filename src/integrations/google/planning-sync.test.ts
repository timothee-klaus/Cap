import { describe, expect, it, vi } from 'vitest'
import { demoState } from '../local/demo'
import { createSheetsApi } from './api'
import { encodeWorkspace, legacySheetNames, type Tables } from './format'
import { mergeWorkspace } from './merge'
import { prepareSync, resolvePlan } from './sync'
import { synchronizeAutomatically } from './automatic'
import type { CapState, PlanningBlock } from '../../shared/model'
import type { GoogleConfig } from './config'
const now = '2026-12-24T08:00:00.000Z'
const personal = () => ({ ...demoState(), mode: 'personal' as const })
const slot = (overrides: Partial<PlanningBlock> = {}): PlanningBlock => ({
  id: crypto.randomUUID(),
  createdAt: now,
  updatedAt: now,
  title: 'Focus',
  kind: 'work',
  taskId: null,
  planningDate: '2026-12-24',
  startTime: '09:00',
  durationMinutes: 30,
  status: 'planned',
  ...overrides,
})
function server(state: CapState) {
  const tables: Record<string, string[][]> = {
    ...encodeWorkspace(state, 'v1-r1', now),
    Autre: [['Texte à conserver'], ['Donnée indépendante']],
  }
  tables.Metadata[2][1] = '1'
  delete tables.PlanningBlocks
  const ids = new Map<number, string>([
    ...legacySheetNames.map((name, id) => [id, name] as [number, string]),
    [4, 'Autre'],
  ])
  const batches: Record<string, unknown>[][] = []
  let fail = false
  const fetcher = vi.fn<typeof fetch>(async (url, init) => {
    const parsed = new URL(String(url))
    const response = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json' },
      })
    if (init?.method === 'POST') {
      const operations = JSON.parse(String(init.body)).requests
      batches.push(operations)
      if (fail) return response({ error: 'Unavailable' }, 503)
      for (const operation of operations) {
        if (operation.duplicateSheet) {
          const op = operation.duplicateSheet
          ids.set(op.newSheetId, op.newSheetName)
          tables[op.newSheetName] = structuredClone(tables[ids.get(op.sourceSheetId)!])
        }
        if (operation.addSheet) {
          const props = operation.addSheet.properties
          ids.set(props.sheetId, props.title)
          tables[props.title] = []
        }
        if (operation.updateCells) {
          const op = operation.updateCells
          tables[ids.get(op.range.sheetId)!] = op.rows.map(
            (row: { values: { userEnteredValue: { stringValue: string } }[] }) =>
              row.values.map((cell) => cell.userEnteredValue.stringValue),
          )
        }
      }
      return response({ replies: [] })
    }
    if (parsed.pathname.includes('values:batchGet'))
      return response({
        valueRanges: parsed.searchParams
          .getAll('ranges')
          .map((name) => ({ values: tables[name.replace(/^'|'$/g, '')] })),
      })
    return response({
      spreadsheetId: 'legacy-test',
      properties: { title: 'Cap existant' },
      sheets: [...ids].map(([sheetId, title]) => ({
        properties: { sheetId, title, gridProperties: { rowCount: 1000, columnCount: 26 } },
      })),
    })
  })
  return {
    api: createSheetsApi(() => 'test-only-token', vi.fn(), fetcher),
    tables,
    ids,
    batches,
    setFail: (value: boolean) => {
      fail = value
    },
  }
}
describe('planning and verified Sheets v2 migration', () => {
  it('reads v1, preserves all four original tabs in one atomic upgrade and adds PlanningBlocks', async () => {
    const original = personal(),
      test = server(original)
    const originalTables = structuredClone(test.tables)
    const old = await test.api.read('legacy-test')
    expect(old.schemaVersion).toBe(1)
    expect(old.state.version).toBe(2)
    expect(old.state.planningBlocks).toEqual([])
    const state = {
      ...old.state,
      planningBlocks: [slot({ taskId: original.tasks[0].id, title: '=Texte littéral' })],
    }
    const revision = await test.api.write(old, state)
    const verified = await test.api.read('legacy-test')
    expect(verified.schemaVersion).toBe(2)
    expect(verified.revision).toBe(revision)
    expect(verified.state.tasks).toEqual(original.tasks)
    expect(verified.state.sessions).toEqual(original.sessions)
    expect(verified.state.projects).toEqual(original.projects)
    expect(verified.state.planningBlocks).toEqual(state.planningBlocks)
    expect(test.batches).toHaveLength(1)
    expect(test.batches[0].filter((op) => op.duplicateSheet)).toHaveLength(4)
    expect(test.batches[0].filter((op) => op.addSheet)).toHaveLength(1)
    expect(test.batches[0].filter((op) => op.updateCells)).toHaveLength(5)
    for (const name of legacySheetNames) {
      const backup = [...test.ids.values()].find((title) => title.startsWith(`Cap v1 ${name} `))!
      expect(test.tables[backup]).toEqual(originalTables[name])
    }
    expect(test.tables.Autre).toEqual(originalTables.Autre)
    await test.api.write(verified, {
      ...state,
      planningBlocks: [{ ...state.planningBlocks[0], startTime: '11:00' }],
    })
    expect(test.batches[1].some((op) => op.addSheet || op.duplicateSheet)).toBe(false)
    expect([...test.ids.values()].filter((name) => name.startsWith('Cap v1 '))).toHaveLength(4)
  })
  it('migrates even when existing domain content has not changed and can retry a failed atomic upgrade', async () => {
    const initial = personal(),
      test = server(initial),
      local = structuredClone(initial),
      save = vi.fn(() => true)
    const config: GoogleConfig = {
      version: 1,
      clientId: 'test.apps.googleusercontent.com',
      document: { id: 'legacy-test', name: 'Cap' },
      base: initial,
      lastSyncedAt: null,
    }
    test.setFail(true)
    await expect(synchronizeAutomatically(test.api, config, () => local, save)).rejects.toThrow()
    expect(test.tables.Metadata[2][1]).toBe('1')
    expect(test.ids.size).toBe(5)
    expect(save).not.toHaveBeenCalled()
    test.setFail(false)
    const result = await synchronizeAutomatically(test.api, config, () => local, save)
    expect(result.kind).toBe('synced')
    expect(test.tables.Metadata[2][1]).toBe('2')
    expect([...test.ids.values()].filter((name) => name.startsWith('Cap v1 '))).toHaveLength(4)
    expect(local).toEqual(initial)
  })
  it('does not silently overwrite preexisting planning data under a v1 metadata marker', async () => {
    const test = server(personal())
    test.ids.set(9, 'PlanningBlocks')
    test.tables.PlanningBlocks = [['Autre format'], ['Ne pas effacer']]
    await expect(test.api.read('legacy-test')).rejects.toThrow('conservées')
    expect(test.batches).toHaveLength(0)
    expect(test.tables.PlanningBlocks[1][0]).toBe('Ne pas effacer')
  })
  it('treats independent conflicting schedules as reviewable conflicts before writing', async () => {
    const base = personal(),
      local = structuredClone(base),
      remote = structuredClone(base)
    local.planningBlocks = [slot({ title: 'Ici' })]
    remote.planningBlocks = [slot({ title: 'Dans Google' })]
    const test = server(remote)
    // v2 remote with an actual PlanningBlocks tab.
    Object.assign(test.tables, encodeWorkspace(remote, 'v2-r1', now) satisfies Tables)
    test.ids.set(9, 'PlanningBlocks')
    const config: GoogleConfig = {
      version: 1,
      clientId: 'test.apps.googleusercontent.com',
      document: { id: 'legacy-test', name: 'Cap' },
      base,
      lastSyncedAt: null,
    }
    const plan = await prepareSync(test.api, config, local, config.document!)
    expect(plan.conflicts).toHaveLength(2)
    const result = await synchronizeAutomatically(
      test.api,
      config,
      () => local,
      vi.fn(() => true),
    )
    expect(result.kind).toBe('review')
    expect(test.batches).toHaveLength(0)
    const onlyLocal = resolvePlan(
      plan,
      Object.fromEntries(plan.conflicts.map((conflict) => [conflict.key, 'local'])),
    )
    expect(onlyLocal.planningBlocks.map((block) => block.title)).toEqual(['Ici'])
    const onlyRemote = resolvePlan(
      plan,
      Object.fromEntries(plan.conflicts.map((conflict) => [conflict.key, 'remote'])),
    )
    expect(onlyRemote.planningBlocks.map((block) => block.title)).toEqual(['Dans Google'])
    expect(() =>
      resolvePlan(plan, { [plan.conflicts[0].key]: 'local', [plan.conflicts[1].key]: 'remote' }),
    ).toThrow('cohérent')
  })
  it('includes planning edits in equality, record changes and ordinary three-way merging', () => {
    const base = personal(),
      old = slot()
    base.planningBlocks = [old]
    const local = structuredClone(base),
      remote = structuredClone(base)
    local.planningBlocks[0].startTime = '10:00'
    const merged = mergeWorkspace(base, local, remote)
    expect(merged.conflicts).toHaveLength(0)
    expect(merged.state.planningBlocks[0].startTime).toBe('10:00')
    remote.planningBlocks[0].startTime = '11:00'
    expect(mergeWorkspace(base, local, remote).conflicts).toHaveLength(1)
  })
})
