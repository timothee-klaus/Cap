import { useState } from 'react'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { categories, taskStatuses, type Task, type Category } from '../../shared/model'
import { FormJourney } from '../../shared/components/FormJourney'
export function TaskForm({
  task,
  projectId: initialProjectId,
  initialDueDate = '',
  onClose,
}: {
  task?: Task
  projectId?: string
  initialDueDate?: string
  onClose: () => void
}) {
  const { state, dispatch } = useWorkspace()
  const [step, setStep] = useState(0)
  const [title, setTitle] = useState(task?.title ?? '')
  const [projectId, setProjectId] = useState(task?.projectId ?? initialProjectId ?? '')
  const [priority, setPriority] = useState(task?.priority ?? 2)
  const [estimate, setEstimate] = useState(task?.estimate ?? 25)
  const [dueDate, setDueDate] = useState(task?.dueDate ?? initialDueDate)
  const [offline, setOffline] = useState(task?.offline ?? false)
  const [description, setDescription] = useState(task?.description ?? '')
  const [category, setCategory] = useState<Category>(task?.category ?? 'personal')
  const [focus, setFocus] = useState<Task['focus']>(task?.focus ?? 'medium')
  const [status, setStatus] = useState<Task['status']>(task?.status ?? 'todo')
  const [nextAction, setNextAction] = useState(task?.nextAction ?? '')
  function save() {
    if (!title.trim()) {
      setStep(0)
      return
    }
    const now = new Date().toISOString()
    if (
      dispatch({
        type: 'task.save',
        task: {
          id: task?.id ?? crypto.randomUUID(),
          createdAt: task?.createdAt ?? now,
          updatedAt: now,
          title: title.trim(),
          description,
          priority,
          estimate,
          dueDate,
          offline,
          projectId: projectId || null,
          category: state.projects.find((p) => p.id === projectId)?.category ?? category,
          focus,
          nextAction,
          status: task?.status === 'active' ? 'active' : status,
          interruptions: task?.interruptions ?? [],
          completedAt: status === 'done' ? (task?.completedAt ?? now) : null,
        },
      })
    )
      onClose()
  }
  const headings = ['Une action concrète', 'Un rythme réaliste', 'Un repère pour commencer']
  const hints = [
    'Le titre suffit pour capturer une idée. Les autres étapes sont là si tu en as besoin.',
    'Donne-toi une estimation et, seulement si nécessaire, une échéance.',
    'Quelques mots pour retrouver le contexte au moment de t’y mettre.',
  ]
  return (
    <FormJourney
      title={task ? 'Modifier la tâche' : 'Nouvelle tâche'}
      steps={['L’action', 'Le rythme', 'Le contexte']}
      step={step}
      setStep={setStep}
      heading={headings[step]}
      hint={hints[step]}
      summary={title}
      saveLabel={task ? 'Enregistrer' : 'Ajouter la tâche'}
      onClose={onClose}
      onSave={save}
    >
      {step === 0 && (
        <>
          <label>
            Que veux-tu faire ?
            <input
              autoFocus
              required
              maxLength={180}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Une action concrète, même petite"
            />
          </label>
          <label>
            Projet
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">Sans projet</option>
              {state.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Priorité
            <select value={priority} onChange={(e) => setPriority(+e.target.value)}>
              <option value={1}>Essentielle</option>
              <option value={2}>Importante</option>
              <option value={3}>Quand possible</option>
            </select>
          </label>
          {task && task.status !== 'active' && (
            <label>
              Statut
              <select value={status} onChange={(e) => setStatus(e.target.value as Task['status'])}>
                {Object.entries(taskStatuses)
                  .filter(([k]) => k !== 'active')
                  .map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </>
      )}
      {step === 1 && (
        <>
          <div className="form-grid">
            <label>
              Durée estimée (min)
              <input
                type="number"
                required
                min={5}
                max={1440}
                step={5}
                value={estimate}
                onChange={(e) => setEstimate(+e.target.value)}
              />
            </label>
            <label>
              Échéance
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </label>
          </div>
          <label>
            Concentration
            <select value={focus} onChange={(e) => setFocus(e.target.value as Task['focus'])}>
              <option value="low">Légère</option>
              <option value="medium">Modérée</option>
              <option value="high">Profonde</option>
            </select>
          </label>
          <label className="check-label">
            <input
              type="checkbox"
              checked={offline}
              onChange={(e) => setOffline(e.target.checked)}
            />
            Réalisable sans connexion ni électricité
          </label>
        </>
      )}
      {step === 2 && (
        <>
          <label>
            Prochaine action
            <input
              value={nextAction}
              onChange={(e) => setNextAction(e.target.value)}
              placeholder="Par où commencer ?"
            />
          </label>
          <label>
            Notes
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Liens, consignes ou résultat attendu…"
            />
          </label>
          {!projectId && (
            <label>
              Catégorie
              <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                {Object.entries(categories).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
    </FormJourney>
  )
}
