import type { CapState, Project, Task } from '../../shared/model'
import { localDate } from '../../features/tracking/rules'
export const emptyState = (): CapState => ({
  version: 2,
  revision: 0,
  mode: 'personal',
  projects: [],
  tasks: [],
  sessions: [],
  planningBlocks: [],
})
export function demoState(): CapState {
  const now = new Date()
  const iso = now.toISOString()
  const base = () => ({ id: crypto.randomUUID(), createdAt: iso, updatedAt: iso })
  const projects: Project[] = [
    {
      ...base(),
      name: 'Atlas · application mobile',
      description: 'Un projet client fictif pour explorer Cap.',
      category: 'professional',
      goal: 'Livrer une première version testable.',
      priority: 1,
      status: 'active',
      deadline: '',
      nextAction: 'Finaliser le parcours de connexion',
      lastActivityAt: iso,
      blocker: '',
    },
    {
      ...base(),
      name: 'Carnet de lecture',
      description: 'Une petite application personnelle.',
      category: 'personal',
      goal: 'Retrouver facilement mes notes de lecture.',
      priority: 2,
      status: 'active',
      deadline: '',
      nextAction: 'Dessiner la vue bibliothèque',
      lastActivityAt: iso,
      blocker: '',
    },
    {
      ...base(),
      name: 'Fondamentaux d’électronique',
      description: 'Un exemple de responsabilité académique.',
      category: 'academic',
      goal: 'Résoudre les exercices sans aide.',
      priority: 2,
      status: 'planned',
      deadline: '',
      nextAction: 'Revoir les circuits du premier ordre',
      lastActivityAt: iso,
      blocker: '',
    },
  ]
  function task(
    title: string,
    p: number,
    priority: number,
    estimate: number,
    offline = false,
  ): Task {
    return {
      ...base(),
      title,
      description: '',
      status: 'todo',
      priority,
      estimate,
      dueDate: localDate(now),
      projectId: projects[p].id,
      category: projects[p].category,
      focus: 'high',
      offline,
      nextAction: '',
      interruptions: [],
      completedAt: null,
    }
  }
  const tasks = [
    task('Finaliser le parcours de connexion', 0, 1, 45),
    task('Pratiquer les circuits RC', 2, 1, 30, true),
    task('Dessiner la vue bibliothèque', 1, 2, 25, true),
    task('Relire les retours de la première démo', 0, 2, 20),
  ]
  tasks[2].status = 'paused'
  tasks[2].nextAction = 'Dessiner les états vide et chargé de la bibliothèque.'
  tasks[2].interruptions.push({
    at: iso,
    reason: 'Imprévu',
    completed: 'La structure de navigation est prête.',
    remaining: 'Les états de la bibliothèque.',
    nextAction: tasks[2].nextAction,
    condition: '',
    checkDate: '',
  })
  return { ...emptyState(), mode: 'demo', projects, tasks }
}
