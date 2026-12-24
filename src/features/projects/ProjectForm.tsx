import { useState } from 'react'
import { useWorkspace } from '../../app/WorkspaceProvider'
import { categories, projectStatuses, type Project, type Category } from '../../shared/model'
import { FormJourney } from '../../shared/components/FormJourney'
export function ProjectForm({ project, onClose }: { project?: Project; onClose: () => void }) {
  const { dispatch } = useWorkspace()
  const [step, setStep] = useState(0)
  const [name, setName] = useState(project?.name ?? '')
  const [goal, setGoal] = useState(project?.goal ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const [category, setCategory] = useState<Category>(project?.category ?? 'personal')
  const [status, setStatus] = useState<Project['status']>(project?.status ?? 'planned')
  const [priority, setPriority] = useState(project?.priority ?? 2)
  const [deadline, setDeadline] = useState(project?.deadline ?? '')
  const [nextAction, setNextAction] = useState(project?.nextAction ?? '')
  const [blocker, setBlocker] = useState(project?.blocker ?? '')
  function save() {
    if (!name.trim()) {
      setStep(0)
      return
    }
    const now = new Date().toISOString()
    if (
      dispatch({
        type: 'project.save',
        project: {
          id: project?.id ?? crypto.randomUUID(),
          createdAt: project?.createdAt ?? now,
          updatedAt: now,
          lastActivityAt: project?.lastActivityAt ?? now,
          name: name.trim(),
          goal,
          description,
          category,
          status,
          priority,
          deadline,
          nextAction,
          blocker,
        },
      })
    )
      onClose()
  }
  const headings = [
    'Quel résultat veux-tu obtenir ?',
    'Quelle place lui donner ?',
    'Comment faire le premier pas ?',
  ]
  const hints = [
    'Un nom et un objectif pour donner une direction au projet.',
    'Un projet peut rester planifié. Tu n’as pas besoin de tout commencer maintenant.',
    'Garde une prochaine action claire et le contexte utile à portée de main.',
  ]
  return (
    <FormJourney
      title={project ? 'Modifier le projet' : 'Nouveau projet'}
      steps={['Le résultat', 'L’organisation', 'La suite']}
      step={step}
      setStep={setStep}
      heading={headings[step]}
      hint={hints[step]}
      summary={name}
      saveLabel="Enregistrer le projet"
      onClose={onClose}
      onSave={save}
    >
      {step === 0 && (
        <>
          <label>
            Nom du projet
            <input
              autoFocus
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Le projet que tu veux faire avancer"
            />
          </label>
          <label>
            Objectif concret
            <input
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="À quoi ressemblera le résultat ?"
            />
          </label>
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
        </>
      )}
      {step === 1 && (
        <>
          <label>
            Statut
            <select value={status} onChange={(e) => setStatus(e.target.value as Project['status'])}>
              {Object.entries(projectStatuses).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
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
          <label>
            Échéance
            <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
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
              placeholder="La première action à portée de main"
            />
          </label>
          <label>
            Blocage ou condition de reprise
            <input
              value={blocker}
              onChange={(e) => setBlocker(e.target.value)}
              placeholder="Seulement si quelque chose bloque"
            />
          </label>
          <label>
            Description
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contexte, liens et informations utiles"
            />
          </label>
        </>
      )}
    </FormJourney>
  )
}
