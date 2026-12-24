import { stateSchema, type CapState } from '../../shared/model'
import { emptyState } from './demo'
export const STORAGE_KEY = 'cap.workspace.v1'
export const migrationBackupKey = (key: string) => `${key}.backup-v1`
export interface WorkspaceStorage {
  read(): CapState
  write(next: CapState, expectedRevision: number): void
}
export function createLocalStorage(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  key = STORAGE_KEY,
): WorkspaceStorage {
  function readStored() {
    const raw = storage.getItem(key)
    if (!raw) return emptyState()
    const source = JSON.parse(raw)
    const state = stateSchema.parse(source)
    if (source.version === 1) {
      // Keep the original bytes before the first migration; a failed backup leaves v1 untouched.
      if (storage.getItem(migrationBackupKey(key)) === null)
        storage.setItem(migrationBackupKey(key), raw)
      if (storage.getItem(key) !== raw)
        throw new Error('Le stockage a changé pendant sa migration. Recharge cet onglet.')
      storage.setItem(key, JSON.stringify(state))
    }
    return state
  }
  return {
    read: readStored,
    write(next, expectedRevision) {
      const raw = storage.getItem(key)
      if (raw && readStored().revision !== expectedRevision)
        throw new Error(
          'Les données ont changé dans un autre onglet. Recharge la page avant de continuer. Ta modification n’a pas été enregistrée.',
        )
      storage.setItem(key, JSON.stringify(stateSchema.parse(next)))
    },
  }
}
export function downloadJson(data: unknown, filename: string) {
  const url = URL.createObjectURL(
    new Blob([typeof data === 'string' ? data : JSON.stringify(data, null, 2)], {
      type: 'application/json',
    }),
  )
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
export const exportWorkspace = (s: CapState) =>
  downloadJson(s, `cap-${new Date().toISOString().slice(0, 10)}.json`)
