import { NotCapDocumentError, type RemoteSnapshot, type SheetsApi } from './api'
export async function findOwnedWorkspaces(api: SheetsApi): Promise<RemoteSnapshot[]> {
  const documents = await api.list()
  const workspaces: RemoteSnapshot[] = []
  for (const document of documents) {
    try {
      const remote = await api.read(document.id)
      if (remote.state.mode !== 'personal')
        throw new Error(
          `L’espace « ${document.name} » utilise un ancien format. Ses données restent conservées dans Google.`,
        )
      workspaces.push(remote)
    } catch (error) {
      // Ignore unrelated spreadsheets; never hide a broken Cap document or a permission failure.
      if (!(error instanceof NotCapDocumentError)) throw error
    }
  }
  return workspaces
}
