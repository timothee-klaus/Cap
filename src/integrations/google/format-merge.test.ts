import { describe, expect, it } from 'vitest'
import { demoState, emptyState } from '../local/demo'
import { cellRows, decodeWorkspace, encodeWorkspace } from './format'
import { mergeWorkspace, sameWorkspace, validateMergedState } from './merge'
import { googleConfigSchema, saveGoogleConfig, GOOGLE_CONFIG_KEY } from './config'
const personal = () => ({ ...demoState(), mode: 'personal' as const })
const now = '2026-12-24T10:00:00.000Z'

describe('Sheets data contract', () => {
  it('round-trips records, empty fields, UUID links and interruption notes', () => {
    const state = personal()
    const tables = encodeWorkspace(state, 'cloud-revision', now)
    const decoded = decodeWorkspace(tables)
    expect(sameWorkspace(state, decoded.state)).toBe(true)
    expect(decoded.revision).toBe('cloud-revision')
    expect(decoded.state.tasks[2].interruptions[0].nextAction).toBe(state.tasks[2].nextAction)
  })
  it('keeps formula-looking user input as a literal string value', () => {
    const text = '=IMPORTXML("https://example.com", "//title")'
    expect(cellRows([[text]])[0].values[0]).toEqual({ userEnteredValue: { stringValue: text } })
  })
  it('rejects unknown columns, invalid JSON and dangling references before writing', () => {
    const state = personal()
    const columns = encodeWorkspace(state, 'r1', now)
    columns.Tasks[0].push('unknown')
    expect(() => decodeWorkspace(columns)).toThrow('format Cap')
    const json = encodeWorkspace(state, 'r1', now)
    json.Tasks[1][14] = '{invalid'
    expect(() => decodeWorkspace(json)).toThrow('JSON invalide')
    const refs = encodeWorkspace(state, 'r1', now)
    refs.Tasks[1][9] = crypto.randomUUID()
    expect(() => decodeWorkspace(refs)).toThrow('données incohérentes')
  })
  it('rejects duplicate metadata and unsupported schemas', () => {
    const tables = encodeWorkspace(personal(), 'r1', now)
    tables.Metadata.push(['app', 'cap'])
    expect(() => decodeWorkspace(tables)).toThrow('métadonnées')
    const future = encodeWorkspace(personal(), 'r1', now)
    future.Metadata[2][1] = '99'
    expect(() => decodeWorkspace(future)).toThrow('v1 ou v2 valide')
  })
  it('refuses cells exceeding the supported Sheets cell limit', () => {
    const state = personal(); state.tasks[0].description = 'x'.repeat(45001)
    expect(() => encodeWorkspace(state, 'r1', now)).toThrow('trop longue')
  })
})
describe('three-way merge', () => {
  it('combines independent changes without choosing a winner by timestamp', () => {
    const base = personal(), local = structuredClone(base), remote = structuredClone(base)
    local.tasks[0].title = 'Modification locale'
    remote.tasks[1].title = 'Modification distante'
    remote.tasks[1].updatedAt = '2020-01-01T00:00:00.000Z'
    const result = mergeWorkspace(base, local, remote)
    expect(result.conflicts).toHaveLength(0)
    expect(result.state.tasks[0].title).toBe('Modification locale')
    expect(result.state.tasks[1].title).toBe('Modification distante')
    expect(() => validateMergedState(result.state)).not.toThrow()
  })
  it('requires explicit resolution when the same record changed on both sides', () => {
    const base = personal(), local = structuredClone(base), remote = structuredClone(base)
    local.tasks[0].title = 'Version locale'; remote.tasks[0].title = 'Version Google'
    const result = mergeWorkspace(base, local, remote)
    expect(result.conflicts).toHaveLength(1)
    const resolved = mergeWorkspace(base, local, remote, { [result.conflicts[0].key]: 'remote' })
    expect(resolved.state.tasks[0].title).toBe('Version Google')
  })
  it('preserves a deletion, but flags deletion versus edit as a conflict', () => {
    const base = personal(), local = structuredClone(base), remote = structuredClone(base)
    local.tasks.shift()
    expect(mergeWorkspace(base, local, remote).state.tasks).toHaveLength(base.tasks.length - 1)
    remote.tasks[0].title = 'Modifiée dans Google'
    const result = mergeWorkspace(base, local, remote)
    expect(result.conflicts).toHaveLength(1)
    expect(result.conflicts[0].local).toBeUndefined()
    expect(mergeWorkspace(base, local, remote, { [result.conflicts[0].key]: 'remote' }).state.tasks).toHaveLength(base.tasks.length)
  })
  it('does not invent deletions on first pairing, and ignores row order for comparison', () => {
    const local = personal(), remote = emptyState()
    const result = mergeWorkspace(null, local, remote)
    expect(result.state.tasks).toHaveLength(local.tasks.length)
    expect(sameWorkspace(local, { ...local, tasks: local.tasks.toReversed(), revision: 99 })).toBe(true)
  })
  it('blocks resolutions that leave orphaned tasks', () => {
    const state = personal(); state.projects.shift()
    expect(() => validateMergedState(state)).toThrow('espace cohérent')
  })
})
it('persists only the explicit connection schema and refuses token fields', () => {
  const config = { version: 1 as const, clientId: 'test.apps.googleusercontent.com', document: null, base: null, lastSyncedAt: null }
  saveGoogleConfig(localStorage, config)
  expect(localStorage.getItem(GOOGLE_CONFIG_KEY)).not.toContain('access_token')
  expect(googleConfigSchema.safeParse({ ...config, access_token: 'do-not-persist' }).success).toBe(false)
})
