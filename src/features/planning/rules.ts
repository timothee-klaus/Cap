import { stateV2Schema, type CapState, type PlanningBlock } from '../../shared/model'
import { minutesTime, occupiesTime, timeMinutes } from '../../shared/planning'

export function dayBlocks(state: CapState, date: string) {
  return state.planningBlocks
    .filter((block) => block.planningDate === date && occupiesTime(block))
    .toSorted((a, b) => a.startTime.localeCompare(b.startTime) || a.id.localeCompare(b.id))
}
function checked(state: CapState, planningBlocks: PlanningBlock[]) {
  const parsed = stateV2Schema.safeParse({ ...state, planningBlocks })
  if (!parsed.success)
    throw new Error(parsed.error.issues[0]?.message ?? 'Ce planning n’est pas valide.')
  return parsed.data.planningBlocks
}
export function saveBlock(state: CapState, block: PlanningBlock, now: string) {
  const previous = state.planningBlocks.find((item) => item.id === block.id)
  const next = { ...block, createdAt: previous?.createdAt ?? block.createdAt, updatedAt: now }
  return checked(
    state,
    previous
      ? state.planningBlocks.map((item) => (item.id === block.id ? next : item))
      : [...state.planningBlocks, next],
  )
}
export function replanBlock(
  state: CapState,
  block: PlanningBlock,
  sourceId: string | null,
  now: string,
) {
  if (state.planningBlocks.some((item) => item.id === block.id))
    throw new Error('Le nouveau créneau doit avoir son propre identifiant.')
  let blocks = state.planningBlocks
  if (sourceId) {
    const source = blocks.find((item) => item.id === sourceId)
    if (!source || source.status === 'done' || source.status === 'cancelled')
      throw new Error('Ce créneau ne peut pas être replanifié.')
    if (source.taskId !== block.taskId || source.kind !== block.kind)
      throw new Error('La replanification doit conserver la tâche et le type du créneau initial.')
    blocks = blocks.map((item) =>
      item.id === sourceId ? { ...item, status: 'interrupted' as const, updatedAt: now } : item,
    )
  }
  return checked(state, [...blocks, { ...block, status: 'planned', updatedAt: now }])
}
export function reorderBlocks(state: CapState, date: string, orderedIds: string[], now: string) {
  const existing = dayBlocks(state, date)
  if (
    orderedIds.length !== existing.length ||
    new Set(orderedIds).size !== existing.length ||
    orderedIds.some((id) => !existing.some((block) => block.id === id))
  )
    throw new Error('L’ordre doit contenir exactement les créneaux de cette journée.')
  if (!existing.length) return state.planningBlocks
  const gaps = existing
    .slice(1)
    .map(
      (block, i) =>
        timeMinutes(block.startTime) -
        timeMinutes(existing[i].startTime) -
        existing[i].durationMinutes,
    )
  let cursor = timeMinutes(existing[0].startTime)
  const updates = new Map<string, PlanningBlock>()
  for (const [i, id] of orderedIds.entries()) {
    const block = existing.find((item) => item.id === id)!
    const startTime = minutesTime(cursor)
    if (block.status === 'done' && startTime !== block.startTime)
      throw new Error(
        'Un créneau terminé reste à son horaire. Déplace les autres créneaux individuellement.',
      )
    updates.set(id, startTime === block.startTime ? block : { ...block, startTime, updatedAt: now })
    cursor += block.durationMinutes + (gaps[i] ?? 0)
  }
  return checked(
    state,
    state.planningBlocks.map((block) => updates.get(block.id) ?? block),
  )
}
export function nextFreeStart(
  state: CapState,
  date: string,
  duration: number,
  preferred = '09:00',
) {
  let cursor = timeMinutes(preferred)
  for (const block of dayBlocks(state, date)) {
    const start = timeMinutes(block.startTime),
      end = start + block.durationMinutes
    if (cursor + duration <= start) break
    if (cursor < end && cursor + duration > start) cursor = end
  }
  if (cursor + duration > 1440)
    throw new Error(
      'Il ne reste pas de créneau assez long ce jour-là. Choisis une autre date ou une durée plus courte.',
    )
  return minutesTime(cursor)
}
