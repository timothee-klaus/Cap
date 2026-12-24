import { describe, expect, it, vi } from 'vitest'
import { demoState } from '../local/demo'
import type { CapState } from '../../shared/model'
import type { RemoteSnapshot, SheetsApi } from './api'
import type { GoogleConfig } from './config'
import { synchronizeAutomatically } from './automatic'
import { applyAction } from '../../features/tasks/actions'

function setup() {
  const base = { ...demoState(), mode: 'personal' as const }
  let local: CapState = structuredClone(base),
    remote: CapState = structuredClone(base),
    revision = 'r1'
  const document = { id: 'auto-test', name: 'Cap' }
  const snapshot = (): RemoteSnapshot => ({
    schemaVersion: 2,
    sheetIds: [0, 1, 2, 3, 4],
    document,
    state: structuredClone(remote),
    revision,
    updatedAt: '2026-12-24T12:00:00.000Z',
    layout: {} as RemoteSnapshot['layout'],
  })
  const config: GoogleConfig = {
    version: 1,
    clientId: 'test.apps.googleusercontent.com',
    document,
    base,
    lastSyncedAt: null,
  }
  const save = vi.fn((state: CapState, expected: number) => {
    expect(local.revision).toBe(expected)
    local = { ...state, revision: expected + 1 }
    return true
  })
  const api: SheetsApi = {
    read: vi.fn(async () => snapshot()),
    write: vi.fn(async (_, state) => {
      remote = structuredClone(state)
      revision = 'r2'
      return revision
    }),
    create: vi.fn(),
    list: vi.fn(),
  }
  return {
    config,
    api,
    save,
    getLocal: () => structuredClone(local),
    editLocal: (change: (state: CapState) => void) => {
      change(local)
      local.revision++
    },
    editRemote: (change: (state: CapState) => void) => change(remote),
    setLocal: (state: CapState) => {
      local = state
    },
    getRemote: () => remote,
  }
}
describe('automatic synchronization', () => {
  it('sends local changes without a preview and verifies the actual write', async () => {
    const test = setup()
    test.editLocal((state) => {
      state.tasks[0].title = 'Ajout local'
    })
    const result = await synchronizeAutomatically(test.api, test.config, test.getLocal, test.save)
    expect(result.kind).toBe('synced')
    expect(test.api.write).toHaveBeenCalledOnce()
    expect(test.getRemote().tasks[0].title).toBe('Ajout local')
    expect(test.api.read).toHaveBeenCalledTimes(3)
  })
  it('preserves edits made during an upload and includes independent remote changes', async () => {
    const test = setup()
    test.editLocal((state) => {
      state.tasks[0].title = 'Premier titre'
    })
    test.editRemote((state) => {
      state.tasks[1].title = 'Changement externe'
    })
    const write = test.api.write
    test.api.write = vi.fn(async (previous, state) => {
      const revision = await write(previous, state)
      test.editLocal((latest) => {
        latest.tasks[0].title = 'Deuxième titre'
      })
      return revision
    })
    const result = await synchronizeAutomatically(test.api, test.config, test.getLocal, test.save)
    expect(result.kind).toBe('synced')
    expect(test.getLocal().tasks[0].title).toBe('Deuxième titre')
    expect(test.getLocal().tasks[1].title).toBe('Changement externe')
    expect(test.getRemote().tasks[0].title).toBe('Premier titre')
    expect(test.save).toHaveBeenCalledOnce()
  })
  it('waits for an explicit conflict choice rather than overwriting either record', async () => {
    const test = setup()
    test.editLocal((state) => {
      state.tasks[0].title = 'Ici'
    })
    test.editRemote((state) => {
      state.tasks[0].title = 'Là-bas'
    })
    const result = await synchronizeAutomatically(test.api, test.config, test.getLocal, test.save)
    expect(result.kind).toBe('review')
    expect(test.api.write).not.toHaveBeenCalled()
    expect(test.save).not.toHaveBeenCalled()
  })
  it('retries without writing when local or remote content changes during comparison', async () => {
    const test = setup()
    const read = vi.mocked(test.api.read).getMockImplementation()!
    vi.mocked(test.api.read).mockImplementationOnce(async (id) => {
      const result = await read(id)
      test.editLocal((state) => {
        state.tasks[0].title = 'Saisie récente'
      })
      return result
    })
    expect(
      (await synchronizeAutomatically(test.api, test.config, test.getLocal, test.save)).kind,
    ).toBe('retry')
    expect(test.api.write).not.toHaveBeenCalled()
    const other = setup()
    const otherRead = vi.mocked(other.api.read).getMockImplementation()!
    vi.mocked(other.api.read)
      .mockImplementationOnce(otherRead)
      .mockImplementationOnce(async (id) => {
        other.editRemote((state) => {
          state.tasks[1].title = 'Édition simultanée'
        })
        return otherRead(id)
      })
    expect(
      (await synchronizeAutomatically(other.api, other.config, other.getLocal, other.save)).kind,
    ).toBe('retry')
    expect(other.api.write).not.toHaveBeenCalled()
  })
  it('sends confirmed task and linked-session deletions with the known merge base', async () => {
    const test = setup()
    const id = test.getLocal().tasks[0].id
    test.setLocal(
      applyAction(test.getLocal(), { type: 'task.delete', id }, new Date().toISOString()),
    )
    expect(
      (await synchronizeAutomatically(test.api, test.config, test.getLocal, test.save)).kind,
    ).toBe('synced')
    expect(test.getRemote().tasks.some((task) => task.id === id)).toBe(false)
    expect(test.getRemote().sessions.some((session) => session.taskId === id)).toBe(false)
  })
  it('keeps local data when an upload fails or its readback does not match', async () => {
    const test = setup()
    test.editLocal((state) => {
      state.tasks[0].title = 'À conserver'
    })
    vi.mocked(test.api.write).mockRejectedValueOnce(new Error('Réseau indisponible'))
    await expect(
      synchronizeAutomatically(test.api, test.config, test.getLocal, test.save),
    ).rejects.toThrow('Réseau indisponible')
    test.api.write = vi.fn(async () => 'unexpected')
    await expect(
      synchronizeAutomatically(test.api, test.config, test.getLocal, test.save),
    ).rejects.toThrow('vérification')
    expect(test.getLocal().tasks[0].title).toBe('À conserver')
    expect(test.save).not.toHaveBeenCalled()
  })
})
