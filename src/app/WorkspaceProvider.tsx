import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { CapState } from '../shared/model'
import { applyAction, type Action } from '../features/tasks/actions'
import { createLocalStorage, STORAGE_KEY } from '../integrations/local/storage'
import { emptyState } from '../integrations/local/demo'
import { formatDuration, sessionDuration } from '../features/tracking/rules'
import type { IconName } from '../shared/components/Icon'
export type ToastTone = 'success' | 'info' | 'warning'
export type ToastNotice = {
  id: number
  message: string
  icon: IconName
  tone?: ToastTone
  undoAction?: Action
}
type Workspace = {
  state: CapState
  error: string
  dispatch: (action: Action) => boolean
  replace: (state: CapState) => boolean
  resumeNotice: { title: string; nextAction: string } | null
  dismissResumeNotice: () => void
  toast: ToastNotice | null
  notify: (notice: {
    message: string
    icon?: IconName
    tone?: ToastTone
    undoAction?: Action
  }) => void
  dismissToast: () => void
  completingIds: Set<string>
  getSnapshot: () => CapState
  replaceFromSync: (state: CapState, expectedRevision: number) => boolean
  storageKey: string
}
const Context = createContext<Workspace | null>(null)
export function WorkspaceProvider({
  children,
  storageKey = STORAGE_KEY,
}: {
  children: ReactNode
  storageKey?: string
}) {
  const [loaded] = useState(() => {
    try {
      return {
        state: createLocalStorage(window.localStorage, storageKey).read(),
        error: '',
        blocked: false,
      }
    } catch {
      return {
        state: emptyState(),
        error:
          'Impossible de lire les données locales. Elles sont conservées : exporte le fichier brut depuis les réglages avant toute récupération.',
        blocked: true,
      }
    }
  })
  const [state, setState] = useState(loaded.state)
  const stateRef = useRef(loaded.state)
  const [error, setError] = useState(loaded.error)
  const [resumeNotice, setResumeNotice] = useState<Workspace['resumeNotice']>(null)
  const [toast, setToast] = useState<ToastNotice | null>(null)
  const [completingIds, setCompletingIds] = useState<Set<string>>(() => new Set())
  const toastSeq = useRef(0)
  const toastTimer = useRef<number | null>(null)
  const completingTimers = useRef<Map<string, number>>(new Map())

  useEffect(() => {
    const map = completingTimers.current
    return () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
      map.forEach((timer) => window.clearTimeout(timer))
      map.clear()
    }
  }, [])

  function dismissToast() {
    if (toastTimer.current !== null) {
      window.clearTimeout(toastTimer.current)
      toastTimer.current = null
    }
    setToast(null)
  }

  function notify(notice: {
    message: string
    icon?: IconName
    tone?: ToastTone
    undoAction?: Action
  }) {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    toastSeq.current += 1
    setToast({
      id: toastSeq.current,
      message: notice.message,
      icon: notice.icon ?? 'check',
      tone: notice.tone ?? 'info',
      undoAction: notice.undoAction,
    })
    toastTimer.current = window.setTimeout(() => {
      toastTimer.current = null
      setToast(null)
    }, 4500)
  }

  function markCompleting(id: string) {
    const existing = completingTimers.current.get(id)
    if (existing !== undefined) window.clearTimeout(existing)
    setCompletingIds((prev) => {
      const next = new Set(prev)
      next.add(id)
      return next
    })
    const timer = window.setTimeout(() => {
      completingTimers.current.delete(id)
      setCompletingIds((prev) => {
        if (!prev.has(id)) return prev
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }, 850)
    completingTimers.current.set(id, timer)
  }

  function clearCompleting(id: string) {
    const existing = completingTimers.current.get(id)
    if (existing !== undefined) {
      window.clearTimeout(existing)
      completingTimers.current.delete(id)
    }
    setCompletingIds((prev) => {
      if (!prev.has(id)) return prev
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }

  function commit(next: CapState, expectedRevision = state.revision) {
    try {
      if (loaded.blocked)
        throw new Error(
          'Le stockage est illisible. Sauvegarde les données brutes depuis les réglages avant de récupérer le stockage.',
        )
      if (stateRef.current.revision !== expectedRevision)
        throw new Error(
          'Les données locales ont changé pendant cette opération. Recommence depuis leur version actuelle.',
        )
      createLocalStorage(window.localStorage, storageKey).write(next, expectedRevision)
      stateRef.current = next
      setState(next)
      setError('')
      return true
    } catch (err) {
      const message =
        err instanceof Error
          ? `${err.message} Si le stockage est indisponible, exporte tes données depuis les réglages.`
          : 'La sauvegarde a échoué. Exporte tes données depuis les réglages.'
      setError(message)
      notify({ message, icon: 'flag', tone: 'warning' })
      return false
    }
  }
  function dispatch(action: Action) {
    try {
      const prevTask =
        action.type === 'task.status'
          ? state.tasks.find((t) => t.id === action.id)
          : action.type === 'task.save'
            ? state.tasks.find((t) => t.id === action.task.id)
            : action.type === 'session.start'
              ? state.tasks.find((t) => t.id === action.taskId)
              : undefined
      const prevProject =
        action.type === 'project.save'
          ? state.projects.find((p) => p.id === action.project.id)
          : undefined
      const prevOpen =
        action.type === 'session.finish' ? state.sessions.find((s) => !s.endedAt) : undefined
      const nowIso = new Date().toISOString()
      const nextState = applyAction(state, action, nowIso)
      const saved = commit(nextState)
      if (!saved) return false

      if (action.type.startsWith('planning.')) {
        notify({ message: action.type === 'planning.delete' ? 'Créneau supprimé' : action.type === 'planning.replan' ? 'Nouveau créneau planifié' : 'Planning mis à jour', icon: 'calendar', tone: 'success' })
      } else if (action.type === 'task.delete') {
        clearCompleting(action.id)
        setResumeNotice(null)
        notify({ message: 'Tâche supprimée', icon: 'trash', tone: 'info' })
      } else if (action.type === 'task.status') {
        if (action.status === 'done') {
          markCompleting(action.id)
          const restoreStatus = prevTask && prevTask.status !== 'done' ? prevTask.status : 'todo'
          notify({
            message: 'Tâche terminée',
            icon: 'check',
            tone: 'success',
            undoAction: { type: 'task.status', id: action.id, status: restoreStatus },
          })
        } else {
          clearCompleting(action.id)
          notify({ message: 'Tâche rouverte', icon: 'arrow', tone: 'info' })
        }
      } else if (action.type === 'task.save') {
        notify({
          message: prevTask ? 'Tâche mise à jour' : 'Tâche ajoutée',
          icon: 'check',
          tone: 'success',
        })
      } else if (action.type === 'project.save') {
        notify({
          message: prevProject ? 'Projet mis à jour' : 'Projet créé',
          icon: 'check',
          tone: 'success',
        })
      } else if (action.type === 'session.start') {
        const nextAction = prevTask?.nextAction
        if (prevTask?.status === 'paused' && nextAction) {
          setResumeNotice({ title: prevTask.title, nextAction })
        } else {
          notify({ message: 'Session démarrée', icon: 'play', tone: 'info' })
        }
      } else if (action.type === 'session.correct') {
        setResumeNotice(null)
        notify({ message: 'Temps corrigé', icon: 'clock', tone: 'success' })
      } else if (action.type === 'session.pause') {
        setResumeNotice(null)
        notify({ message: 'Session mise en pause', icon: 'pause', tone: 'info' })
      } else if (action.type === 'session.finish') {
        const durationText = prevOpen
          ? formatDuration(sessionDuration(prevOpen, Date.parse(nowIso)))
          : ''
        notify({
          message: action.complete
            ? `Session et tâche terminées${durationText ? ` · ${durationText}` : ''}`
            : `Session enregistrée${durationText ? ` · ${durationText}` : ''}`,
          icon: 'check',
          tone: 'success',
        })
      }
      return true
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Action impossible.'
      setError(message)
      notify({ message, icon: 'flag', tone: 'warning' })
      return false
    }
  }
  return (
    <Context.Provider
      value={{
        state,
        error,
        dispatch,
        resumeNotice,
        dismissResumeNotice: () => setResumeNotice(null),
        toast,
        notify,
        dismissToast,
        completingIds,
        storageKey,
        getSnapshot: () => {
          if (loaded.blocked)
            throw new Error(
              'Le stockage local est illisible. Récupère tes données avant de synchroniser.',
            )
          if (
            localStorage.getItem(storageKey) &&
            createLocalStorage(localStorage, storageKey).read().revision !==
              stateRef.current.revision
          )
            throw new Error(
              'Un autre onglet a modifié les données locales. Recharge cet onglet avant de synchroniser.',
            )
          return structuredClone(stateRef.current)
        },
        replaceFromSync: (next, expectedRevision) =>
          commit({ ...next, revision: expectedRevision + 1 }, expectedRevision),
        replace: (next) => {
          const saved = commit({ ...next, revision: state.revision + 1 })
          if (saved) {
            setResumeNotice(null)
            completingTimers.current.forEach((timer) => window.clearTimeout(timer))
            completingTimers.current.clear()
            setCompletingIds(new Set())
            notify({ message: 'Espace mis à jour', icon: 'check', tone: 'success' })
          }
          return saved
        },
      }}
    >
      {children}
    </Context.Provider>
  )
}
// The provider and hook intentionally share this small module.
// eslint-disable-next-line react-refresh/only-export-components
export function useWorkspace() {
  const context = useContext(Context)
  if (!context) throw new Error('WorkspaceProvider is required')
  return context
}
