import { useEffect, useState } from 'react'
import { NavLink, Route, Routes, Link, useLocation, useNavigate } from 'react-router-dom'
import { useWorkspace } from './app/WorkspaceProvider'
import { Dashboard } from './features/dashboard/Dashboard'
import { TasksPage } from './features/tasks/TasksPage'
import { TaskForm } from './features/tasks/TaskForm'
import { ProjectsPage } from './features/projects/ProjectsPage'
import { ProjectForm } from './features/projects/ProjectForm'
import { ProjectDetails } from './features/projects/ProjectDetails'
import { TaskDetails } from './features/tasks/TaskDetails'
import { SessionPanel } from './features/tracking/SessionPanel'
import { ResumeNotification } from './features/tracking/ResumeNotification'
import { ActionToast } from './features/tracking/ActionToast'
import { TrackingPage } from './features/tracking/TrackingPage'
import { SettingsPage } from './features/settings/SettingsPage'
import { Icon, type IconName } from './shared/components/Icon'
import type { Project, Task } from './shared/model'
import { useGoogleSync } from './integrations/google/GoogleSyncProvider'
import { useGoogleSession } from './integrations/google/GoogleSessionProvider'
import { ProfileAvatar } from './shared/components/ProfileAvatar'
import { CalendarPage } from './features/calendar/CalendarPage'
import { DayPlanner } from './features/planning/DayPlanner'
import { recentProjects } from './features/tracking/rules'
import { ProductivityReminders } from './features/tracking/ProductivityReminders'
const navigation: { to: string; label: string; shortLabel: string; icon: IconName }[] = [
  { to: '/', label: 'Aujourd’hui', shortLabel: 'Jour', icon: 'dashboard' },
  { to: '/planning', label: 'Planning', shortLabel: 'Planning', icon: 'clock' },
  { to: '/tasks', label: 'Mes tâches', shortLabel: 'Tâches', icon: 'tasks' },
  { to: '/projects', label: 'Mes projets', shortLabel: 'Projets', icon: 'projects' },
  { to: '/calendar', label: 'Calendrier', shortLabel: 'Dates', icon: 'calendar' },
  { to: '/activity', label: 'Mon activité', shortLabel: 'Activité', icon: 'chart' },
]
export default function App() {
  const { state, error } = useWorkspace()
  const googleSync = useGoogleSync()
  const { user } = useGoogleSession()
  const { pathname, hash } = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    const openReminder = (event: MessageEvent) => {
      if (event.data?.type === 'CAP_OPEN_REMINDER')
        navigate(event.data.url === '/planning' ? '/planning' : '/')
    }
    navigator.serviceWorker?.addEventListener('message', openReminder)
    return () => navigator.serviceWorker?.removeEventListener('message', openReminder)
  }, [navigate])
  useEffect(() => {
    const target = hash ? document.getElementById(hash.slice(1)) : null
    if (target) target.scrollIntoView({ block: 'start' })
    else window.scrollTo(0, 0)
  }, [pathname, hash])
  const [taskForm, setTaskForm] = useState<{
    task?: Task
    projectId?: string
    dueDate?: string
  } | null>(null)
  const [taskDetail, setTaskDetail] = useState<string | null>(null)
  const [projectForm, setProjectForm] = useState<{ project?: Project } | null>(null)
  const [online, setOnline] = useState(navigator.onLine)
  const openTask = (task?: Task, projectId?: string) => {
    if (task) setTaskDetail(task.id)
    else setTaskForm({ projectId })
  }
  const openProject = (project?: Project) => setProjectForm({ project })
  const activeProjects = recentProjects(state)
    .filter((p) => ['active', 'planned'].includes(p.status))
    .slice(0, 4)
  const routeContext = (() => {
    if (pathname === '/') return { parent: 'Espace', current: 'Aujourd’hui' }
    if (pathname === '/tasks') return { parent: 'Espace', current: 'Mes tâches' }
    if (pathname === '/projects') return { parent: 'Espace', current: 'Mes projets' }
    if (pathname.startsWith('/projects/')) {
      const id = pathname.slice('/projects/'.length)
      const project = state.projects.find((p) => p.id === id)
      return { parent: 'Mes projets', current: project?.name ?? 'Projet' }
    }
    if (pathname === '/activity') return { parent: 'Espace', current: 'Mon activité' }
    if (pathname === '/calendar') return { parent: 'Espace', current: 'Calendrier' }
    if (pathname === '/planning') return { parent: 'Espace', current: 'Planning' }
    if (pathname === '/settings') return { parent: 'Espace', current: 'Réglages & données' }
    return { parent: 'Espace', current: 'Cap' }
  })()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const element = e.target as HTMLElement
      if (
        e.key.toLowerCase() === 'n' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName) &&
        !element.isContentEditable &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        setTaskForm({})
      }
    }
    const onNetwork = () => setOnline(navigator.onLine)
    window.addEventListener('keydown', onKey)
    window.addEventListener('online', onNetwork)
    window.addEventListener('offline', onNetwork)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('online', onNetwork)
      window.removeEventListener('offline', onNetwork)
    }
  }, [])
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Aller au contenu
      </a>
      <aside className="sidebar">
        <div className="sidebar-header">
          <Link to="/" className="brand" aria-label="Cap, accueil">
            <span className="brand-mark">
              <Icon name="compass" size={23} />
            </span>
            <span>cap</span>
          </Link>
          <span className="sidebar-tagline">Espace de focus</span>
        </div>
        <nav aria-label="Navigation principale">
          {navigation.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'} aria-label={n.label}>
              <Icon name={n.icon} />
              <span className="nav-label-full">{n.label}</span>
              <span className="nav-label-short" aria-hidden="true">
                {n.shortLabel}
              </span>
              {n.to === '/tasks' && (
                <span className="nav-count">
                  {state.tasks.filter((t) => !['done', 'cancelled'].includes(t.status)).length}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        {activeProjects.length > 0 && (
          <div className="sidebar-projects" aria-label="Projets actifs">
            <span className="sidebar-section-label">Projets</span>
            {activeProjects.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`sidebar-project ${pathname === `/projects/${p.id}` ? 'active' : ''}`}
                onClick={() => navigate(`/projects/${p.id}`)}
                title={p.name}
              >
                <i className={`category-dot ${p.category}`} aria-hidden="true" />
                <span className="sidebar-project-name">{p.name}</span>
              </button>
            ))}
          </div>
        )}
        <div className="sidebar-bottom">
          <NavLink className="settings-link" to="/settings">
            <Icon name="settings" />
            <span>Réglages & données</span>
          </NavLink>
          <div className="local-status">
            Stockage local<small>Sur cet appareil</small>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <Link to="/" className="mobile-brand" aria-label="Cap, accueil">
            cap
          </Link>
          <div className="topbar-context">
            <span className="topbar-parent">{routeContext.parent}</span>
            <span className="topbar-sep" aria-hidden="true">
              /
            </span>
            <span className="topbar-current">{routeContext.current}</span>
          </div>
          <div className="topbar-actions">
            <span className="save-status">
              <i className={`status-light ${online ? '' : 'offline'}`} aria-hidden="true" />
              <Link to="/settings#google-sync">
                {!online
                  ? 'Sans connexion'
                  : googleSync.plan
                    ? 'Conflit à résoudre'
                    : googleSync.busy
                      ? 'Google en cours…'
                      : googleSync.config.document
                        ? googleSync.dirty
                          ? 'Modifications à synchroniser'
                          : googleSync.connected
                            ? 'Google connecté'
                            : 'Google à reconnecter'
                        : 'Mode local'}
              </Link>
            </span>
            <button className="button secondary quick-add" onClick={() => openTask()}>
              <Icon name="plus" size={16} />
              Capture rapide<kbd>N</kbd>
            </button>
            <Link
              to="/settings"
              className="profile-avatar"
              aria-label="Ouvrir les réglages"
              title={user?.name || user?.email}
            >
              <ProfileAvatar user={user} />
            </Link>
          </div>
        </header>
        <main id="main-content" tabIndex={-1}>
          {error && (
            <div role="alert" className="error-banner">
              {error}
            </div>
          )}
          {googleSync.plan && pathname !== '/settings' && (
            <div className="sync-attention" role="status">
              <p>Des modifications demandent ton choix avant de poursuivre la synchronisation.</p>
              <Link to="/settings#google-sync">Vérifier les versions</Link>
            </div>
          )}
          {pathname !== '/' && <SessionPanel onTask={openTask} />}
          <div className="route-stage" key={pathname}>
            <Routes>
              <Route
                path="/"
                element={
                  <Dashboard
                    onTask={openTask}
                    onProject={(project) => navigate(`/projects/${project.id}`)}
                  />
                }
              />
              <Route path="/tasks" element={<TasksPage onTask={openTask} />} />
              <Route path="/projects" element={<ProjectsPage onProject={openProject} />} />
              <Route
                path="/projects/:projectId"
                element={<ProjectDetails onTask={openTask} onProject={openProject} />}
              />
              <Route path="/activity" element={<TrackingPage />} />
              <Route
                path="/planning"
                element={
                  <>
                    <div className="page-heading">
                      <div>
                        <h1>Planning</h1>
                        <p>Créneaux réservés et tâches à prendre librement.</p>
                      </div>
                      <Link className="button secondary" to="/calendar">
                        <Icon name="calendar" size={17} />
                        Voir les échéances
                      </Link>
                    </div>
                    <DayPlanner onTask={openTask} />
                  </>
                }
              />
              <Route
                path="/calendar"
                element={
                  <CalendarPage
                    onTask={openTask}
                    onProject={(project) => navigate(`/projects/${project.id}`)}
                    onCreate={(dueDate) => setTaskForm({ dueDate })}
                  />
                }
              />
              <Route path="/settings" element={<SettingsPage />} />
              <Route
                path="*"
                element={
                  <div className="empty-state">
                    <h1>Ce chemin ne mène pas à une page.</h1>
                    <Link className="button primary" to="/">
                      Revenir à aujourd’hui
                    </Link>
                  </div>
                }
              />
            </Routes>
          </div>
          <footer className="page-footer">
            <span>Données conservées sur cet appareil</span>
            <span>Version locale</span>
          </footer>
        </main>
      </div>
      {taskDetail && (
        <TaskDetails
          id={taskDetail}
          onClose={() => setTaskDetail(null)}
          onEdit={(task) => {
            setTaskDetail(null)
            setTaskForm({ task })
          }}
        />
      )}
      {taskForm && (
        <TaskForm
          task={taskForm.task}
          projectId={taskForm.projectId}
          initialDueDate={taskForm.dueDate}
          onClose={() => setTaskForm(null)}
        />
      )}
      {projectForm && (
        <ProjectForm project={projectForm.project} onClose={() => setProjectForm(null)} />
      )}
      <div className="notification-dock">
        <ProductivityReminders scope="planning" />
        <ResumeNotification />
        <ActionToast />
      </div>
    </div>
  )
}
