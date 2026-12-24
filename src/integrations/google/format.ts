import { stateSchema, type CapState } from '../../shared/model'

type Kind = 'text' | 'number' | 'boolean' | 'json' | 'nullable'
type Column = readonly [string, Kind]
export const tableColumns: Record<'Projects' | 'Tasks' | 'Sessions', readonly Column[]> = {
  Projects: [
    ['id', 'text'],
    ['createdAt', 'text'],
    ['updatedAt', 'text'],
    ['name', 'text'],
    ['description', 'text'],
    ['category', 'text'],
    ['goal', 'text'],
    ['priority', 'number'],
    ['status', 'text'],
    ['deadline', 'text'],
    ['nextAction', 'text'],
    ['lastActivityAt', 'text'],
    ['blocker', 'text'],
  ],
  Tasks: [
    ['id', 'text'],
    ['createdAt', 'text'],
    ['updatedAt', 'text'],
    ['title', 'text'],
    ['description', 'text'],
    ['status', 'text'],
    ['priority', 'number'],
    ['estimate', 'number'],
    ['dueDate', 'text'],
    ['projectId', 'nullable'],
    ['category', 'text'],
    ['focus', 'text'],
    ['offline', 'boolean'],
    ['nextAction', 'text'],
    ['interruptions', 'json'],
    ['completedAt', 'nullable'],
  ],
  Sessions: [
    ['id', 'text'],
    ['createdAt', 'text'],
    ['updatedAt', 'text'],
    ['taskId', 'text'],
    ['startedAt', 'text'],
    ['endedAt', 'nullable'],
    ['segments', 'json'],
    ['note', 'text'],
  ],
}
export const sheetNames = ['Projects', 'Tasks', 'Sessions', 'Metadata'] as const
export type SheetName = (typeof sheetNames)[number]
export type Tables = Record<SheetName, string[][]>
export const MAX_RECORDS = 10000
export const MAX_CELL_LENGTH = 45000
const metadataKeys = ['app', 'schemaVersion', 'syncRevision', 'mode', 'updatedAt'] as const

export function encodeWorkspace(state: CapState, revision: string, now: string): Tables {
  stateSchema.parse(state)
  const tables = {} as Tables
  for (const [name, records] of [
    ['Projects', state.projects],
    ['Tasks', state.tasks],
    ['Sessions', state.sessions],
  ] as const) {
    if (records.length > MAX_RECORDS)
      throw new Error('Ce document dépasse la limite de 10 000 enregistrements par onglet.')
    const columns = tableColumns[name]
    tables[name] = [
      columns.map(([key]) => key),
      ...records.map((record) =>
        columns.map(([key, kind]) => {
          const value = (record as unknown as Record<string, unknown>)[key]
          const text = value == null ? '' : kind === 'json' ? JSON.stringify(value) : String(value)
          if (text.length > MAX_CELL_LENGTH)
            throw new Error(
              'Une note est trop longue pour tenir dans une cellule Google Sheets. Réduis-la avant de synchroniser.',
            )
          return text
        }),
      ),
    ]
  }
  tables.Metadata = [
    ['key', 'value'],
    ['app', 'cap'],
    ['schemaVersion', '1'],
    ['syncRevision', revision],
    ['mode', state.mode],
    ['updatedAt', now],
  ]
  return tables
}
function decodeTable(name: keyof typeof tableColumns, values: unknown[][]) {
  const columns = tableColumns[name]
  const header = values[0] ?? []
  if (header.length !== columns.length || columns.some(([key], i) => header[i] !== key))
    throw new Error(
      `L’onglet ${name} ne respecte pas le format Cap. Aucune donnée ne sera écrasée.`,
    )
  if (values.length > MAX_RECORDS + 1)
    throw new Error('Le document dépasse la limite prise en charge par Cap.')
  return values
    .slice(1)
    .filter((row) => row.some((cell) => cell !== '' && cell != null))
    .map((row) => {
      if (row.length > columns.length)
        throw new Error(
          `Des colonnes inconnues ont été ajoutées à ${name}. Conserve-les dans un autre onglet avant de synchroniser.`,
        )
      return Object.fromEntries(
        columns.map(([key, kind], i) => {
          const value = row[i] ?? ''
          if (kind === 'json') {
            try {
              return [key, JSON.parse(String(value))]
            } catch {
              throw new Error(`Le champ ${key} de ${name} contient un JSON invalide.`)
            }
          }
          if (kind === 'number') {
            if (value === '' || !Number.isFinite(Number(value)))
              throw new Error(`Le champ ${key} de ${name} doit être un nombre.`)
            return [key, Number(value)]
          }
          if (kind === 'boolean') {
            if (![true, false, 'true', 'false'].includes(value as boolean | string))
              throw new Error(`Le champ ${key} de ${name} doit valoir true ou false.`)
            return [key, value === true || value === 'true']
          }
          if (kind === 'nullable') return [key, value === '' ? null : value]
          return [key, value]
        }),
      )
    })
}
export function decodeWorkspace(tables: Record<SheetName, unknown[][]>): {
  state: CapState
  revision: string
  updatedAt: string
} {
  const metadata = tables.Metadata
  if (metadata[0]?.[0] !== 'key' || metadata[0]?.[1] !== 'value' || metadata[0]?.length !== 2)
    throw new Error('Ce document n’est pas un document Cap compatible.')
  const entries = metadata.slice(1).filter((row) => row.some((v) => v !== '' && v != null))
  if (
    entries.some(
      (row) => row.length > 2 || !metadataKeys.includes(row[0] as (typeof metadataKeys)[number]),
    ) ||
    new Set(entries.map((row) => row[0])).size !== entries.length
  )
    throw new Error(
      'Les métadonnées du document ne sont pas compatibles avec cette version de Cap.',
    )
  const meta = Object.fromEntries(entries.map((row) => [String(row[0]), row[1]]))
  if (
    meta.app !== 'cap' ||
    String(meta.schemaVersion) !== '1' ||
    typeof meta.syncRevision !== 'string' ||
    !meta.syncRevision ||
    typeof meta.updatedAt !== 'string' ||
    !Number.isFinite(Date.parse(meta.updatedAt))
  )
    throw new Error('Ce document n’est pas un document Cap v1 valide.')
  const parsed = stateSchema.safeParse({
    version: 1,
    revision: 0,
    mode: meta.mode,
    projects: decodeTable('Projects', tables.Projects),
    tasks: decodeTable('Tasks', tables.Tasks),
    sessions: decodeTable('Sessions', tables.Sessions),
  })
  if (!parsed.success)
    throw new Error(
      'Le document contient des données incohérentes (identifiants, dates, références ou sessions). Corrige-les dans Sheets avant de synchroniser ; tes données locales sont conservées.',
    )
  return { state: parsed.data, revision: meta.syncRevision, updatedAt: meta.updatedAt }
}

export function cellRows(values: string[][]) {
  // Explicit string values preserve user text, including leading '=': no formulas are evaluated.
  return values.map((row) => ({
    values: row.map((text) => ({ userEnteredValue: { stringValue: text } })),
  }))
}
