import { describe, expect, it, vi } from 'vitest'
import { demoState } from './demo'
import { createLocalStorage, migrationBackupKey, STORAGE_KEY } from './storage'
import { stateSchema } from '../../shared/model'
import { googleConfigSchema } from '../google/config'
const legacy = () => {
  const state = demoState()
  const { planningBlocks: _blocks, ...rest } = state
  void _blocks
  return { ...rest, version: 1, revision: 7 }
}
describe('non-destructive v1 to v2 migration', () => {
  it('migrates all old fields, without inventing any planned dates from deadlines', () => {
    const old = legacy()
    old.tasks[0].dueDate = '2027-01-15'
    old.tasks[0].description = 'Texte exact — été.'
    const next = stateSchema.parse(old)
    expect(next.version).toBe(2)
    expect(next.planningBlocks).toEqual([])
    expect(next.tasks).toEqual(old.tasks)
    expect(next.projects).toEqual(old.projects)
    expect(next.sessions).toEqual(old.sessions)
    expect(next.revision).toBe(7)
  })
  it('backs up the original bytes before writing v2 and never replaces that backup', () => {
    const old = legacy(),
      raw = JSON.stringify(old, null, 2)
    localStorage.setItem(STORAGE_KEY, raw)
    const storage = createLocalStorage(localStorage),
      next = storage.read()
    expect(localStorage.getItem(migrationBackupKey(STORAGE_KEY))).toBe(raw)
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).version).toBe(2)
    storage.write({ ...next, revision: 8 }, 7)
    expect(storage.read().revision).toBe(8)
    expect(localStorage.getItem(migrationBackupKey(STORAGE_KEY))).toBe(raw)
  })
  it('leaves v1 unchanged if backup storage fails and rejects invalid old data', () => {
    const old = legacy(),
      raw = JSON.stringify(old),
      setItem = vi.fn(() => {
        throw new Error('Quota')
      })
    expect(() =>
      createLocalStorage({ getItem: (key) => (key === STORAGE_KEY ? raw : null), setItem }).read(),
    ).toThrow('Quota')
    expect(setItem).toHaveBeenCalledWith(migrationBackupKey(STORAGE_KEY), raw)
    old.tasks[0].projectId = crypto.randomUUID()
    const invalid = JSON.stringify(old)
    localStorage.setItem(STORAGE_KEY, invalid)
    expect(() => createLocalStorage(localStorage).read()).toThrow()
    expect(localStorage.getItem(STORAGE_KEY)).toBe(invalid)
    expect(localStorage.getItem(migrationBackupKey(STORAGE_KEY))).toBeNull()
  })
  it('migrates old merge anchors too, without dropping their content', () => {
    const old = legacy()
    const config = googleConfigSchema.parse({
      version: 1,
      clientId: 'test.apps.googleusercontent.com',
      document: null,
      base: old,
      lastSyncedAt: null,
    })
    expect(config.base?.version).toBe(2)
    expect(config.base?.tasks).toEqual(old.tasks)
    expect(config.base?.planningBlocks).toEqual([])
  })
  it('rejects v1 payloads carrying unrecognized planning data instead of discarding it', () => {
    expect(
      stateSchema.safeParse({ ...legacy(), planningBlocks: [{ title: 'Ne pas supprimer' }] })
        .success,
    ).toBe(false)
    expect(stateSchema.safeParse({ ...legacy(), version: 3 }).success).toBe(false)
  })
})
