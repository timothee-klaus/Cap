import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { WorkspaceProvider } from '../../app/WorkspaceProvider'
import { demoState } from '../../integrations/local/demo'
import { createLocalStorage } from '../../integrations/local/storage'
import { applyAction } from './actions'
import { SessionPanel } from '../tracking/SessionPanel'
import { ResumeNotification } from '../tracking/ResumeNotification'
import { ActionToast } from '../tracking/ActionToast'
import { TaskRow } from './TaskRow'
import { STORAGE_KEY } from '../../integrations/local/storage'
it('shows the saved next action only in a dismissible notification when resuming', async () => {
  const user = userEvent.setup()
  let state = demoState()
  state = applyAction(
    state,
    { type: 'session.start', taskId: state.tasks[0].id, sessionId: crypto.randomUUID() },
    '2026-12-23T09:00:00.000Z',
  )
  state = applyAction(
    state,
    {
      type: 'session.pause',
      blocked: false,
      interruption: {
        at: '2026-12-23T09:15:00.000Z',
        reason: 'Imprévu',
        completed: '',
        remaining: '',
        nextAction: 'Tester le premier parcours',
        condition: '',
        checkDate: '',
      },
    },
    '2026-12-23T09:15:00.000Z',
  )
  createLocalStorage(localStorage).write(state, 0)
  render(
    <WorkspaceProvider>
      <SessionPanel onTask={vi.fn()} />
      <ResumeNotification />
    </WorkspaceProvider>,
  )
  const session = screen.getByRole('region', { name: 'Session actuelle' })
  expect(within(session).queryByText('Tester le premier parcours')).not.toBeInTheDocument()
  expect(screen.queryByRole('status', { name: 'Rappel de reprise' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Reprendre' }))
  expect(within(session).getByText('Session en cours')).toBeVisible()
  const notice = screen.getByRole('status', { name: 'Rappel de reprise' })
  expect(within(notice).getByText(state.tasks[0].title)).toBeVisible()
  expect(within(notice).getByText('Tester le premier parcours')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Fermer le rappel de reprise' }))
  expect(screen.queryByRole('status', { name: 'Rappel de reprise' })).not.toBeInTheDocument()
})

it.each(['Note de reprise modifiée', ''])('uses the current return note %j instead of reviving an old interruption', async (nextAction) => {
  const user = userEvent.setup()
  const state = demoState()
  state.tasks[2].nextAction = nextAction
  createLocalStorage(localStorage).write(state, 0)
  render(<WorkspaceProvider><TaskRow task={state.tasks[2]} onEdit={vi.fn()} /><ResumeNotification /></WorkspaceProvider>)
  await user.click(screen.getByRole('button', { name: `Reprendre ${state.tasks[2].title}` }))
  const notice = screen.queryByRole('status', { name: 'Rappel de reprise' })
  if (nextAction) expect(notice).toHaveTextContent(nextAction)
  else expect(notice).not.toBeInTheDocument()
})

it('shows a confirmation toast with Undo when completing a task and restores it cleanly', async () => {
  const user = userEvent.setup()
  const state = demoState()
  const target = state.tasks[0]
  createLocalStorage(localStorage).write(state, 0)
  render(
    <WorkspaceProvider>
      <TaskRow task={target} onEdit={vi.fn()} willLeave />
      <ActionToast />
    </WorkspaceProvider>,
  )
  await user.click(screen.getByRole('button', { name: `Terminer ${target.title}` }))
  const toast = screen.getByRole('status', { name: 'Confirmation' })
  expect(within(toast).getByText('Tâche terminée')).toBeVisible()
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).tasks[0].status).toBe('done')
  await user.click(within(toast).getByRole('button', { name: 'Annuler' }))
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).tasks[0].status).toBe('todo')
  expect(screen.getByRole('status', { name: 'Confirmation' })).toHaveTextContent('Tâche rouverte')
})
