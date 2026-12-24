import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGoogleAuth, GOOGLE_LOGIN_SCOPES, GOOGLE_SCOPE } from './auth'
import { createSheetsApi, NotCapDocumentError } from './api'
import { demoState } from '../local/demo'
import { encodeWorkspace, sheetNames } from './format'
type OAuth = NonNullable<Window['google']>['accounts']['oauth2']
afterEach(() => {
  delete window.google
  vi.useRealTimers()
  vi.restoreAllMocks()
})
describe('Google authorization', () => {
  it('requests identity and drive.file and keeps the token in memory until expiry', async () => {
    vi.useFakeTimers()
    const init: OAuth['initTokenClient'] = vi.fn((config) => ({
      requestAccessToken: () =>
        config.callback({
          access_token: 'private-test-token',
          expires_in: 3600,
          scope: GOOGLE_SCOPE,
        }),
    }))
    window.google = {
      accounts: { oauth2: { initTokenClient: init, hasGrantedAllScopes: () => true } },
    }
    const changed = vi.fn(),
      auth = createGoogleAuth(changed)
    await auth.authorize('test.apps.googleusercontent.com')
    expect(init).toHaveBeenCalledWith(
      expect.objectContaining({ scope: GOOGLE_LOGIN_SCOPES, include_granted_scopes: false }),
    )
    expect(auth.getToken()).toBe('private-test-token')
    expect(Object.values(localStorage).join()).not.toContain('private-test-token')
    vi.advanceTimersByTime(3570000)
    expect(() => auth.getToken()).toThrow('expiré')
    expect(changed).toHaveBeenLastCalledWith(false)
  })
  it('handles popup cancellation and denied scope without retaining a token', async () => {
    window.google = {
      accounts: {
        oauth2: {
          initTokenClient: (config) => ({
            requestAccessToken: () => config.error_callback({ type: 'popup_closed' }),
          }),
          hasGrantedAllScopes: () => false,
        },
      },
    }
    const auth = createGoogleAuth(vi.fn())
    await expect(auth.authorize('test.apps.googleusercontent.com')).rejects.toThrow(
      'fenêtre Google a été fermée',
    )
    expect(() => auth.getToken()).toThrow('expiré')
    window.google.accounts.oauth2.initTokenClient = (config) => ({
      requestAccessToken: () => config.callback({ access_token: 'not-granted', expires_in: 3600 }),
    })
    await expect(auth.authorize('test.apps.googleusercontent.com')).rejects.toThrow(
      'pas été autorisé',
    )
  })
})

const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const personal = () => ({ ...demoState(), mode: 'personal' as const })
const metadata = {
  spreadsheetId: 'test-document',
  properties: { title: 'Cap de test' },
  sheets: sheetNames.map((title, i) => ({
    properties: { sheetId: i, title, gridProperties: { rowCount: 1000, columnCount: 26 } },
  })),
}
describe('real REST adapter with mocked HTTP responses', () => {
  it('distinguishes unrelated spreadsheets from incomplete Cap documents', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        response({
          ...metadata,
          sheets: [
            {
              properties: {
                sheetId: 0,
                title: 'Notes',
                gridProperties: { rowCount: 10, columnCount: 10 },
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(response({ ...metadata, sheets: metadata.sheets.slice(0, 2) }))
    const api = createSheetsApi(() => 'token', vi.fn(), fetcher)
    await expect(api.read('unrelated')).rejects.toBeInstanceOf(NotCapDocumentError)
    await expect(api.read('broken-cap')).rejects.toThrow('semble incomplet')
  })
  it('reads and validates the actual four-tab response shape', async () => {
    const state = personal(),
      tables = encodeWorkspace(state, 'r1', '2026-12-24T10:00:00.000Z')
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(metadata))
      .mockResolvedValueOnce(
        response({ valueRanges: sheetNames.map((name) => ({ values: tables[name] })) }),
      )
    const api = createSheetsApi(() => 'private-token', vi.fn(), fetcher)
    const remote = await api.read('test-document')
    expect(remote.state.tasks).toEqual(state.tasks)
    expect(fetcher.mock.calls[1][0]).toContain('valueRenderOption=UNFORMATTED_VALUE')
    expect(fetcher.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: 'Bearer private-token',
    })
  })
  it('creates one spreadsheet containing all data without changing sharing permissions', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(response({ spreadsheetId: 'new-file', properties: { title: 'Cap' } }))
    const api = createSheetsApi(() => 'private-token', vi.fn(), fetcher)
    await api.create(personal(), 'Cap')
    expect(fetcher.mock.calls[0][0]).toBe('https://sheets.googleapis.com/v4/spreadsheets')
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body))
    expect(
      body.sheets.map((sheet: { properties: { title: string } }) => sheet.properties.title),
    ).toEqual(sheetNames)
    expect(JSON.stringify(body)).not.toContain('private-token')
    expect(body).not.toHaveProperty('permissions')
  })
  it('updates all managed tabs in one batch and clears removed trailing rows', async () => {
    const state = personal(),
      tables = encodeWorkspace(state, 'r1', '2026-12-24T10:00:00.000Z')
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response(metadata))
      .mockResolvedValueOnce(
        response({ valueRanges: sheetNames.map((name) => ({ values: tables[name] })) }),
      )
      .mockResolvedValueOnce(response({ replies: [] }))
    const api = createSheetsApi(() => 'token', vi.fn(), fetcher)
    const remote = await api.read('test-document')
    state.tasks.pop()
    await api.write(remote, state)
    expect(fetcher).toHaveBeenCalledTimes(3)
    const body = JSON.parse(String(fetcher.mock.calls[2][1]?.body))
    expect(body.requests).toHaveLength(5)
    const tasks = body.requests[1].updateCells
    expect(tasks.range.endRowIndex).toBe(remote.state.tasks.length + 1)
    expect(tasks.rows).toHaveLength(state.tasks.length + 1)
    expect(tasks.fields).toBe('userEnteredValue')
  })
  it('handles token expiry and sanitized server/network failures', async () => {
    const expired = vi.fn(),
      fetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValue(response({ error: { message: 'sensitive server details' } }, 401))
    const api = createSheetsApi(() => 'private-token', expired, fetcher)
    await expect(api.list()).rejects.toThrow('expiré')
    expect(expired).toHaveBeenCalledOnce()
    fetcher.mockRejectedValueOnce(new Error('sensitive request details'))
    await expect(api.list()).rejects.toThrow('injoignable')
    fetcher.mockResolvedValueOnce(response({ error: 'denied' }, 403))
    await expect(api.list()).rejects.toThrow('refuse l’accès')
  })
})
