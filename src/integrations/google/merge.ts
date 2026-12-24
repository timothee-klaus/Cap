import {
  stateSchema,
  type CapState,
  type Project,
  type Task,
  type WorkSession,
} from '../../shared/model'
import { emptyState } from '../local/demo'

export type Collection = 'projects' | 'tasks' | 'sessions'
export type SyncRecord = Project | Task | WorkSession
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
export const collections: Collection[] = ['projects', 'tasks', 'sessions']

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
      if (canonical(l) === canonical(r)) selected = l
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
  return { state: result, conflicts }
}
export function validateMergedState(state: CapState): CapState {
  const parsed = stateSchema.safeParse(state)
  if (!parsed.success)
    throw new Error(
      'Ces choix ne forment pas un espace cohérent : vérifie les projets liés et termine les sessions concurrentes avant de réessayer. Aucune donnée n’a été remplacée.',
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
