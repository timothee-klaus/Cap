import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { WorkspaceProvider } from '../../app/WorkspaceProvider'
import { TaskForm } from './TaskForm'
import { STORAGE_KEY } from '../../integrations/local/storage'
it('captures an inbox task with its chosen priority and saves it', async () => {
  const user = userEvent.setup()
  const close = vi.fn()
  render(
    <WorkspaceProvider>
      <TaskForm onClose={close} />
    </WorkspaceProvider>,
  )
  await user.type(screen.getByLabelText('Que veux-tu faire ?'), 'Préparer la prochaine action')
  await user.selectOptions(screen.getByLabelText('Priorité'), '1')
  await user.click(screen.getByRole('button', { name: 'Ajouter la tâche' }))
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!)
  expect(saved.tasks.at(-1)).toMatchObject({
    title: 'Préparer la prochaine action',
    priority: 1,
    projectId: null,
  })
  expect(close).toHaveBeenCalledOnce()
})

it('keeps the draft between short steps and saves the context', async () => {
  const user = userEvent.setup()
  render(
    <WorkspaceProvider>
      <TaskForm onClose={vi.fn()} />
    </WorkspaceProvider>,
  )
  await user.type(screen.getByLabelText('Que veux-tu faire ?'), 'Préparer une démonstration')
  await user.click(screen.getByRole('button', { name: 'Continuer' }))
  await user.clear(screen.getByLabelText('Durée estimée (min)'))
  await user.type(screen.getByLabelText('Durée estimée (min)'), '40')
  await user.click(screen.getByRole('button', { name: 'Retour' }))
  expect(screen.getByLabelText('Que veux-tu faire ?')).toHaveValue('Préparer une démonstration')
  await user.click(screen.getByRole('button', { name: 'Continuer' }))
  expect(screen.getByLabelText('Durée estimée (min)')).toHaveValue(40)
  await user.click(screen.getByRole('button', { name: 'Continuer' }))
  await user.type(screen.getByLabelText('Prochaine action'), 'Ouvrir le projet exemple')
  await user.type(screen.getByLabelText('Notes'), 'Présenter les états de chargement')
  await user.click(screen.getByRole('button', { name: 'Ajouter la tâche' }))
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).tasks.at(-1)).toMatchObject({
    estimate: 40,
    nextAction: 'Ouvrir le projet exemple',
    description: 'Présenter les états de chargement',
  })
})
