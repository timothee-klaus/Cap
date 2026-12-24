import type { CapState } from '../../shared/model'
import type { SheetsApi, RemoteSnapshot } from './api'
import type { GoogleConfig } from './config'
import { mergeWorkspace, sameWorkspace, validateMergedState } from './merge'
import { prepareSync, resolvePlan, type SyncPlan } from './sync'

export type AutomaticResult =
  | { kind: 'synced'; remote: RemoteSnapshot }
  | { kind: 'review'; plan: SyncPlan }
  | { kind: 'retry' }
export async function synchronizeAutomatically(
  api: SheetsApi,
  config: GoogleConfig,
  getLocal: () => CapState,
  saveLocal: (state: CapState, revision: number) => boolean,
): Promise<AutomaticResult> {
  if (!config.document || !config.base)
    throw new Error('Cet espace doit être associé avant la synchronisation automatique.')
  const local = getLocal()
  const plan = await prepareSync(api, config, local, config.document)
  if (plan.conflicts.length) return { kind: 'review', plan }
  const merged = resolvePlan(plan, {})
  const current = await api.read(config.document.id)
  // A changed remote or a new local edit before writing gets a fresh comparison.
  const latest = getLocal()
  if (
    current.revision !== plan.remote.revision ||
    !sameWorkspace(current.state, plan.remote.state) ||
    latest.revision !== local.revision ||
    !sameWorkspace(latest, local)
  )
    return { kind: 'retry' }
  let verified = current
  if (current.schemaVersion === 1 || !sameWorkspace(merged, current.state)) {
    const revision = await api.write(current, merged)
    verified = await api.read(current.document.id)
    if (verified.schemaVersion !== 2 || verified.revision !== revision || !sameWorkspace(verified.state, merged))
      throw new Error(
        'La vérification de l’envoi a échoué. Tes modifications locales sont conservées ; Cap réessaiera après une nouvelle lecture.',
      )
  }
  // The user may keep editing during the request. Rebase those edits instead of replacing them.
  const after = getLocal()
  const rebased = mergeWorkspace(local, after, verified.state)
  if (rebased.conflicts.length)
    return { kind: 'review', plan: { ...rebased, local: after, base: local, remote: verified } }
  const next = validateMergedState(rebased.state)
  if (!sameWorkspace(after, next) && !saveLocal(next, after.revision))
    throw new Error(
      'Google est à jour, mais la copie locale n’a pas pu être enregistrée. Tes données sont conservées.',
    )
  return { kind: 'synced', remote: verified }
}
