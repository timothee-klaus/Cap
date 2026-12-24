import {
  stateSchema,
  type CapState,
  type Project,
  type Task,
  type WorkSession,
  type PlanningBlock,
} from '../../shared/model'
import { planningOverlaps } from '../../shared/planning'
import { emptyState } from '../local/demo'

export type Collection = 'projects' | 'tasks' | 'sessions' | 'planningBlocks'
export type SyncRecord = Project | Task | WorkSession | PlanningBlock
export type Conflict = {
  key: string
  collection: Collection
  id: string
  label: string
  local?: SyncRecord
  remote?: SyncRecord
}
export type ConflictChoices = Record<string, 'local' | 'remote'>
export type MergeResult = { state: CapState; conflicts: Conflict[] }
export const collections: Collection[] = ['projects', 'tasks', 'sessions', 'planningBlocks']

// Deterministic JSON comparison only: timestamps never decide whose edit wins.
export function canonical(value: unknown): string {
  if (value === undefined) return 'undefined'
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value !== null && typeof value === 'object')
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`)
      .join(',')}}`
  return JSON.stringify(value)
}
export function sameWorkspace(a: CapState, b: CapState) {
  return (
    collections.every(
      (key) =>
        canonical([...a[key]].sort((x, y) => x.id.localeCompare(y.id))) ===
        canonical([...b[key]].sort((x, y) => x.id.localeCompare(y.id))),
    ) && a.mode === b.mode
  )
}
export function mergeWorkspace(
  base: CapState | null,
  local: CapState,
  remote: CapState,
  choices: ConflictChoices = {},
): MergeResult {
  const result: CapState = { ...emptyState(), revision: local.revision, mode: 'personal' }
  const conflicts: Conflict[] = []
  for (const collection of collections) {
    const old = new Map<string, SyncRecord>((base?.[collection] ?? []).map((row) => [row.id, row]))
    const here = new Map<string, SyncRecord>(local[collection].map((row) => [row.id, row]))
    const there = new Map<string, SyncRecord>(remote[collection].map((row) => [row.id, row]))
    const rows: SyncRecord[] = []
    for (const id of new Set([...old.keys(), ...here.keys(), ...there.keys()])) {
      const b = old.get(id),
        l = here.get(id),
        r = there.get(id)
      let selected: SyncRecord | undefined
      const chosen = choices[`${collection}:${id}`]
      if (chosen) selected = chosen === 'remote' ? r : l
      else if (canonical(l) === canonical(r)) selected = l
      else if (canonical(l) === canonical(b)) selected = r
      else if (canonical(r) === canonical(b)) selected = l
      else {
        const key = `${collection}:${id}`
        const record = l ?? r!
        const label =
          'title' in record
            ? record.title
            : 'name' in record
              ? record.name
              : `Session du ${new Date(record.startedAt).toLocaleString('fr')}`
        conflicts.push({ key, collection, id, label, local: l, remote: r })
        selected = choices[key] === 'remote' ? r : l
      }
      if (selected) rows.push(selected)
    }
    // Each collection is built from records of that collection; validate the aggregate below.
    Object.assign(result, { [collection]: rows })
  }
  function constraintConflict(collection: Collection, id: string, label: string) {
    const key = `${collection}:${id}`
    if (conflicts.some((conflict) => conflict.key === key)) return
    const l = local[collection].find((item) => item.id === id),
      r = remote[collection].find((item) => item.id === id)
    conflicts.push({ key, collection, id, label, local: l, remote: r })
    const selected = choices[key] === 'remote' ? r : l
    Object.assign(result, {
      [collection]: [
        ...result[collection].filter((item) => item.id !== id),
        ...(selected ? [selected] : []),
      ],
    })
  }
  const overlaps = planningOverlaps(result.planningBlocks)
  for (const [a, b] of overlaps)
    for (const block of [a, b])
      constraintConflict(
        'planningBlocks',
        block.id,
        `Chevauchement : ${block.title} (${block.planningDate} à ${block.startTime})`,
      )
  for (const block of [...result.planningBlocks])
    if (block.taskId && !result.tasks.some((task) => task.id === block.taskId)) {
      constraintConflict(
        'tasks',
        block.taskId,
        `Tâche supprimée liée au créneau « ${block.title} »`,
      )
      constraintConflict(
        'planningBlocks',
        block.id,
        `Créneau lié à une tâche supprimée : ${block.title}`,
      )
    }
  return { state: result, conflicts }
}
export function validateMergedState(state: CapState): CapState {
  const parsed = stateSchema.safeParse(state)
  if (!parsed.success)
    throw new Error(
      `Ces choix ne forment pas un espace cohérent : ${parsed.error.issues[0]?.message ?? 'vérifie les références et les horaires'}. Aucune donnée n’a été remplacée.`,
    )
  return parsed.data
}
export function changedRecords(before: CapState, after: CapState) {
  return collections.reduce((total, key) => {
    const old = new Map(before[key].map((row) => [row.id, canonical(row)]))
    const next = new Map(after[key].map((row) => [row.id, canonical(row)]))
    return (
      total +
      [...new Set([...old.keys(), ...next.keys()])].filter((id) => old.get(id) !== next.get(id))
        .length
    )
  }, 0)
}
