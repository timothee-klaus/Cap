import type { CapState } from '../../shared/model'
import { emptyState } from '../local/demo'
import type { GoogleConfig, GoogleDocument } from './config'
import type { RemoteSnapshot, SheetsApi } from './api'
import {
  mergeWorkspace,
  sameWorkspace,
  validateMergedState,
  type ConflictChoices,
  type MergeResult,
} from './merge'

export type SyncPlan = MergeResult & {
  local: CapState
  base: CapState | null
  remote: RemoteSnapshot
}
export async function prepareSync(
  api: SheetsApi,
  config: GoogleConfig,
  local: CapState,
  document: GoogleDocument,
): Promise<SyncPlan> {
  const remote = await api.read(document.id)
  if (remote.state.mode !== 'personal')
    throw new Error(
      'Ce document contient un espace de démonstration. Utilise un document personnel pour la synchronisation.',
    )
  // Never upload fictional demo records when opening a personal remote workspace.
  const source = local.mode === 'demo' ? { ...emptyState(), revision: local.revision } : local
  const base = local.mode !== 'demo' && config.document?.id === document.id ? config.base : null
  return {
    ...mergeWorkspace(base, source, remote.state),
    local: structuredClone(local),
    base,
    remote,
  }
}
export function resolvePlan(plan: SyncPlan, choices: ConflictChoices) {
  if (plan.conflicts.some((conflict) => !choices[conflict.key]))
    throw new Error('Choisis une version pour chaque conflit avant de synchroniser.')
  const source =
    plan.local.mode === 'demo' ? { ...emptyState(), revision: plan.local.revision } : plan.local
  return validateMergedState(mergeWorkspace(plan.base, source, plan.remote.state, choices).state)
}
export function assertLocalUnchanged(current: CapState, expected: CapState) {
  if (current.revision !== expected.revision || !sameWorkspace(current, expected))
    throw new Error(
      'Ton espace local a changé depuis cet aperçu. Relis le document pour préparer une nouvelle synchronisation ; tes modifications sont conservées.',
    )
}
export async function applySync(
  api: SheetsApi,
  plan: SyncPlan,
  choices: ConflictChoices,
  getLocal: () => CapState,
  saveLocal: (state: CapState, expectedRevision: number) => boolean,
): Promise<RemoteSnapshot> {
  const merged = resolvePlan(plan, choices)
  assertLocalUnchanged(getLocal(), plan.local)
  const current = await api.read(plan.remote.document.id)
  if (current.revision !== plan.remote.revision || !sameWorkspace(current.state, plan.remote.state))
    throw new Error(
      'Le document Google a changé depuis l’aperçu. Aucune écriture n’a été effectuée. Relis-le pour comparer les nouvelles modifications.',
    )
  assertLocalUnchanged(getLocal(), plan.local)
  let verified = current
  if (current.schemaVersion === 1 || !sameWorkspace(merged, current.state)) {
    const revision = await api.write(current, merged)
    verified = await api.read(current.document.id)
    if (verified.schemaVersion !== 2 || verified.revision !== revision || !sameWorkspace(verified.state, merged))
      throw new Error(
        'La relecture après envoi ne correspond pas aux données envoyées. Le document a peut-être changé en parallèle. Les données locales sont conservées ; relis le document avant de continuer.',
      )
  }
  assertLocalUnchanged(getLocal(), plan.local)
  if (!sameWorkspace(plan.local, merged) && !saveLocal(merged, plan.local.revision))
    throw new Error(
      'Le document Google a été vérifié, mais sa copie locale n’a pas pu être enregistrée. Conserve cet onglet, exporte tes données locales et relis le document avant de réessayer.',
    )
  return verified
}
