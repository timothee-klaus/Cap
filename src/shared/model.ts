import { z } from 'zod'
import { planningBlockSchema, planningOverlaps } from './planning'
export type { PlanningBlock } from './planning'
const timestamp = z.iso.datetime()
const optionalDate = z.union([z.iso.date(), z.literal('')])
const base = { id: z.uuid(), createdAt: timestamp, updatedAt: timestamp }
export const categorySchema = z.enum(['professional', 'personal', 'academic', 'community'])
export const projectStatusSchema = z.enum([
  'considering',
  'planned',
  'active',
  'paused',
  'blocked',
  'done',
  'abandoned',
])
export const taskStatusSchema = z.enum(['todo', 'active', 'paused', 'blocked', 'done', 'cancelled'])
export const interruptionSchema = z.object({
  at: timestamp,
  reason: z.string(),
  completed: z.string(),
  remaining: z.string(),
  nextAction: z.string().min(1),
  condition: z.string(),
  checkDate: optionalDate,
})
export const projectSchema = z.object({
  ...base,
  name: z.string().trim().min(1).max(120),
  description: z.string(),
  category: categorySchema,
  goal: z.string(),
  priority: z.number().int().min(1).max(3),
  status: projectStatusSchema,
  deadline: optionalDate,
  nextAction: z.string(),
  lastActivityAt: timestamp,
  blocker: z.string(),
})
export const taskSchema = z.object({
  ...base,
  title: z.string().trim().min(1).max(180),
  description: z.string(),
  status: taskStatusSchema,
  priority: z.number().int().min(1).max(3),
  estimate: z.number().int().min(5).max(1440),
  dueDate: optionalDate,
  projectId: z.uuid().nullable(),
  category: categorySchema,
  focus: z.enum(['low', 'medium', 'high']),
  offline: z.boolean(),
  nextAction: z.string(),
  interruptions: z.array(interruptionSchema),
  completedAt: timestamp.nullable(),
})
export const sessionSchema = z.object({
  ...base,
  taskId: z.uuid(),
  startedAt: timestamp,
  endedAt: timestamp.nullable(),
  segments: z.array(z.object({ start: timestamp, end: timestamp.nullable() })).min(1),
  note: z.string(),
})
const workspaceShape = {
  revision: z.number().int().min(0),
  mode: z.enum(['demo', 'personal']),
  projects: z.array(projectSchema),
  tasks: z.array(taskSchema),
  sessions: z.array(sessionSchema),
}
export const stateV2Schema = z
  .object({
    ...workspaceShape,
    version: z.literal(2),
    planningBlocks: z.array(planningBlockSchema),
  })
  .strict()
  .superRefine((state, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
    const ids = [...state.projects, ...state.tasks, ...state.sessions, ...state.planningBlocks].map(
      (item) => item.id,
    )
    if (new Set(ids).size !== ids.length) fail('Duplicate identifiers')
    if (state.sessions.filter((s) => !s.endedAt).length > 1)
      fail('Only one open session is allowed')
    state.planningBlocks.forEach((block) => {
      if (block.taskId && !state.tasks.some((task) => task.id === block.taskId))
        fail('Créneau lié à une tâche introuvable.')
    })
    const overlap = planningOverlaps(state.planningBlocks)[0]
    if (overlap)
      fail(
        `Les créneaux « ${overlap[0].title} » et « ${overlap[1].title} » se chevauchent le ${overlap[0].planningDate}.`,
      )
    state.tasks.forEach((t) => {
      if (t.projectId && !state.projects.some((p) => p.id === t.projectId)) fail('Unknown project')
    })
    state.sessions.forEach((s) => {
      if (!state.tasks.some((t) => t.id === s.taskId)) fail('Unknown task')
      if (
        s.segments.filter((p) => !p.end).length > 1 ||
        (s.endedAt && s.segments.some((p) => !p.end))
      )
        fail('Invalid open segments')
      s.segments.forEach((p, i) => {
        const prev = s.segments[i - 1]
        if (
          Date.parse(p.start) < Date.parse(s.startedAt) ||
          (p.end && Date.parse(p.end) < Date.parse(p.start)) ||
          (prev && (!prev.end || Date.parse(prev.end) > Date.parse(p.start))) ||
          (s.endedAt && Date.parse(p.end ?? p.start) > Date.parse(s.endedAt))
        )
          fail('Invalid segment chronology')
      })
    })
  })
export const stateV1Schema = z.object({ ...workspaceShape, version: z.literal(1) }).strict()
export const stateSchema = z.union([
  stateV2Schema,
  stateV1Schema
    .transform((state): z.input<typeof stateV2Schema> => ({
      ...state,
      version: 2,
      planningBlocks: [],
    }))
    .pipe(stateV2Schema),
])
export type Category = z.infer<typeof categorySchema>
export type Project = z.infer<typeof projectSchema>
export type Task = z.infer<typeof taskSchema>
export type WorkSession = z.infer<typeof sessionSchema>
export type Interruption = z.infer<typeof interruptionSchema>
export type CapState = z.infer<typeof stateV2Schema>
export const categories: Record<Category, string> = {
  professional: 'Professionnel',
  personal: 'Personnel',
  academic: 'Académique',
  community: 'Communauté',
}
export const taskStatuses: Record<Task['status'], string> = {
  todo: 'À faire',
  active: 'En cours',
  paused: 'En pause',
  blocked: 'Bloquée',
  done: 'Terminée',
  cancelled: 'Annulée',
}
export const projectStatuses: Record<Project['status'], string> = {
  considering: 'À envisager',
  planned: 'Planifié',
  active: 'Actif',
  paused: 'En pause',
  blocked: 'Bloqué',
  done: 'Terminé',
  abandoned: 'Abandonné',
}
