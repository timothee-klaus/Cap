import { describe, expect, it, vi } from 'vitest'
import { demoState, emptyState } from '../local/demo'
import type { CapState } from '../../shared/model'
import type { RemoteSnapshot, SheetsApi } from './api'
import { prepareSync, applySync, resolvePlan } from './sync'
import type { GoogleConfig } from './config'
const document = { id: 'test-document', name: 'Cap de test' }
function snapshot(state: CapState, revision = 'r1'): RemoteSnapshot {
  return {
    schemaVersion: 2,
    sheetIds: [0, 1, 2, 3, 4],
    document,
    state: structuredClone(state),
    revision,
    updatedAt: '2026-12-24T10:00:00.000Z',
    layout: {
      Projects: {
        sheetId: 0,
        rowCount: 1000,
        columnCount: 26,
        usedRows: state.projects.length + 1,
      },
      Tasks: { sheetId: 1, rowCount: 1000, columnCount: 26, usedRows: state.tasks.length + 1 },
      Sessions: { sheetId: 2, rowCount: 1000, columnCount: 26, usedRows: 1 },
      Metadata: { sheetId: 3, rowCount: 1000, columnCount: 26, usedRows: 6 },
      PlanningBlocks: { sheetId: 4, rowCount: 1000, columnCount: 26, usedRows: 1 },
    },
  }
}
function setup() {
  const base: CapState = { ...demoState(), mode: 'personal' }
  const local = structuredClone(base)
  const remote = snapshot(base)
  const config: GoogleConfig = {
    version: 1,
    clientId: 'test.apps.googleusercontent.com',
    document,
    base,
    lastSyncedAt: null,
  }
  const api: SheetsApi = {
    read: vi.fn().mockResolvedValue(remote),
    list: vi.fn(),
    create: vi.fn(),
    write: vi.fn().mockResolvedValue('r2'),
  }
  return { base, local, remote, config, api }
}
describe('verified manual synchronization', () => {
  it('writes a merge, reads it back, and only then commits local changes', async () => {
    const { local, remote, config, api } = setup()
    local.tasks[0].title = 'Travail local'
    remote.state.tasks[1].title = 'Travail distant'
    const plan = await prepareSync(api, config, local, document)
    vi.mocked(api.read)
      .mockResolvedValueOnce(remote)
      .mockResolvedValueOnce(snapshot(plan.state, 'r2'))
    const save = vi.fn().mockReturnValue(true)
    const verified = await applySync(api, plan, {}, () => local, save)
    expect(api.write).toHaveBeenCalledOnce()
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        tasks: expect.arrayContaining([
          expect.objectContaining({ title: 'Travail local' }),
          expect.objectContaining({ title: 'Travail distant' }),
        ]),
      }),
      local.revision,
    )
    expect(verified.revision).toBe('r2')
  })
  it('blocks remote changes made after preview, even without updating metadata', async () => {
    const { local, remote, config, api } = setup()
    const plan = await prepareSync(api, config, local, document)
    const changed = structuredClone(remote)
    changed.state.tasks[0].title = 'Modification après aperçu'
    vi.mocked(api.read).mockResolvedValue(changed)
    const save = vi.fn()
    await expect(applySync(api, plan, {}, () => local, save)).rejects.toThrow(
      'changé depuis l’aperçu',
    )
    expect(api.write).not.toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()
  })
  it('blocks local edits after preview without making a remote write', async () => {
    const { local, config, api } = setup()
    const plan = await prepareSync(api, config, local, document)
    const edited = { ...local, revision: local.revision + 1 }
    await expect(applySync(api, plan, {}, () => edited, vi.fn())).rejects.toThrow(
      'espace local a changé',
    )
    expect(api.write).not.toHaveBeenCalled()
  })
  it('does not apply a failed upload or an unverified response locally', async () => {
    const { local, remote, config, api } = setup()
    local.tasks[0].title = 'À envoyer'
    const plan = await prepareSync(api, config, local, document)
    const save = vi.fn()
    vi.mocked(api.write).mockRejectedValueOnce(new Error('Hors connexion'))
    await expect(applySync(api, plan, {}, () => local, save)).rejects.toThrow('Hors connexion')
    expect(save).not.toHaveBeenCalled()
    vi.mocked(api.write).mockResolvedValue('r2')
    vi.mocked(api.read).mockResolvedValue(remote)
    await expect(applySync(api, plan, {}, () => local, save)).rejects.toThrow(
      'relecture après envoi',
    )
    expect(save).not.toHaveBeenCalled()
  })
  it('refuses to discard edits made locally while a write was in flight', async () => {
    const { local, remote, config, api } = setup()
    local.tasks[0].title = 'À envoyer'
    const plan = await prepareSync(api, config, local, document)
    let current = local
    vi.mocked(api.read)
      .mockResolvedValueOnce(remote)
      .mockImplementationOnce(async () => {
        current = { ...local, revision: local.revision + 1 }
        return snapshot(plan.state, 'r2')
      })
    const save = vi.fn()
    await expect(applySync(api, plan, {}, () => current, save)).rejects.toThrow(
      'espace local a changé',
    )
    expect(save).not.toHaveBeenCalled()
  })
  it('does not upload fictional demo rows when opening a personal document', async () => {
    const { config, api } = setup()
    vi.mocked(api.read).mockResolvedValue(snapshot(emptyState()))
    const plan = await prepareSync(api, config, demoState(), document)
    expect(plan.state.tasks).toHaveLength(0)
    expect(plan.state.projects).toHaveLength(0)
  })
  it('requires choices for conflicts and applies an explicitly chosen remote version without overwriting Google', async () => {
    const { local, remote, config, api } = setup()
    local.tasks[0].title = 'Version locale'
    remote.state.tasks[0].title = 'Version Google'
    const plan = await prepareSync(api, config, local, document)
    expect(() => resolvePlan(plan, {})).toThrow('chaque conflit')
    const save = vi.fn().mockReturnValue(true)
    await applySync(api, plan, { [plan.conflicts[0].key]: 'remote' }, () => local, save)
    expect(api.write).not.toHaveBeenCalled()
    expect(save.mock.calls[0][0].tasks[0].title).toBe('Version Google')
  })
})
