import { z } from 'zod'

export const timeSchema = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Indique une heure valide au format HH:mm.')
export const timeMinutes = (time: string) => {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}
export const minutesTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
export const planningBlockSchema = z
  .object({
    id: z.uuid(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    title: z.string().trim().min(1).max(180),
    kind: z.enum(['work', 'break', 'leisure', 'commitment']),
    taskId: z.uuid().nullable(),
    planningDate: z.iso.date(),
    startTime: timeSchema,
    durationMinutes: z.number().int().min(5).max(1440),
    status: z.enum(['planned', 'done', 'interrupted', 'cancelled']),
  })
  .superRefine((block, ctx) => {
    if (timeMinutes(block.startTime) + block.durationMinutes > 1440)
      ctx.addIssue({
        code: 'custom',
        message: 'Le créneau doit se terminer avant la fin de cette journée.',
      })
    if (block.kind !== 'work' && block.taskId !== null)
      ctx.addIssue({
        code: 'custom',
        message: 'Seul un créneau de travail peut être lié à une tâche.',
      })
  })
export type PlanningBlock = z.infer<typeof planningBlockSchema>
export const occupiesTime = (block: PlanningBlock) =>
  block.status === 'planned' || block.status === 'done'
export function planningOverlaps(blocks: PlanningBlock[]): [PlanningBlock, PlanningBlock][] {
  const sorted = blocks
    .filter(occupiesTime)
    .toSorted(
      (a, b) =>
        a.planningDate.localeCompare(b.planningDate) || a.startTime.localeCompare(b.startTime),
    )
  const pairs: [PlanningBlock, PlanningBlock][] = []
  for (let i = 0; i < sorted.length; i++)
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i],
        b = sorted[j]
      if (
        a.planningDate !== b.planningDate ||
        timeMinutes(b.startTime) >= timeMinutes(a.startTime) + a.durationMinutes
      )
        break
      pairs.push([a, b])
    }
  return pairs
}
export const planningKinds: Record<PlanningBlock['kind'], string> = {
  work: 'Travail',
  break: 'Pause',
  leisure: 'Loisir',
  commitment: 'Engagement',
}
