import { stateSchema } from '../../shared/model'
import { STORAGE_KEY } from './storage'
export const LEGACY_OWNER_KEY = 'cap.legacy-owner.v1'
export const accountWorkspaceKey = (id: string) => `${STORAGE_KEY}:${id}`
export const accountRecoveryKey = (id: string) => `cap.legacy-recovery.v1:${id}`
export function inspectLegacyWorkspace(storage: Pick<Storage, 'getItem'>, accountId: string) {
  const owner = storage.getItem(LEGACY_OWNER_KEY)
  if (owner && owner !== accountId) return null
  if (
    storage.getItem(accountRecoveryKey(accountId)) ||
    storage.getItem(accountWorkspaceKey(accountId))
  )
    return null
  const raw = storage.getItem(STORAGE_KEY)
  if (!raw) return null
  const state = stateSchema.parse(JSON.parse(raw))
  if (!state.projects.length && !state.tasks.length && !state.sessions.length && !state.planningBlocks.length) return null
  return { ...state, mode: 'personal' as const }
}
export function finishLegacyRecovery(
  storage: Pick<Storage, 'setItem' | 'getItem'>,
  accountId: string,
) {
  const owner = storage.getItem(LEGACY_OWNER_KEY)
  if (owner && owner !== accountId)
    throw new Error('Ces données locales sont déjà associées à un autre compte.')
  storage.setItem(LEGACY_OWNER_KEY, accountId)
  storage.setItem(accountRecoveryKey(accountId), '1')
}
