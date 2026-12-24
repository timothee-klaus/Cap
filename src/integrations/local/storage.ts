import { stateSchema, type CapState } from '../../shared/model'
import { emptyState } from './demo'
export const STORAGE_KEY = 'cap.workspace.v1'
export interface WorkspaceStorage {
  read(): CapState
  write(next: CapState, expectedRevision: number): void
}
export function createLocalStorage(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  key = STORAGE_KEY,
): WorkspaceStorage {
  return {
    read() {
      const raw = storage.getItem(key)
      return raw ? stateSchema.parse(JSON.parse(raw)) : emptyState()
    },
    write(next, expectedRevision) {
      const raw = storage.getItem(key)
      if (raw && stateSchema.parse(JSON.parse(raw)).revision !== expectedRevision)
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
