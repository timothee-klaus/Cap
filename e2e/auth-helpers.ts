import { expect, type Page } from '@playwright/test'
import type { CapState } from '../src/shared/model'
import { encodeWorkspace, legacySheetNames, sheetNames } from '../src/integrations/google/format'

export const accountKey = 'cap.workspace.v1:google-test-user'
// Explicit HTTP/GIS mocks for browser tests; production has no bypass.
export async function mockGoogle(page: Page, initial?: CapState) {
  await page.addInitScript(
    ({ initial, accountKey }) => {
      localStorage.setItem(
        'cap.google.v1',
        JSON.stringify({ clientId: 'test.apps.googleusercontent.com' }),
      )
      if (initial && !localStorage.getItem(accountKey))
        localStorage.setItem(accountKey, JSON.stringify({ ...initial, mode: 'personal' }))
    },
    { initial, accountKey },
  )
  let subject = 'google-test-user'
  let deny = false
  let created = false
  let writes = 0
  const ids = new Map<number, string>(sheetNames.map((name, id) => [id, name]))
  const tables: Record<string, string[][]> = {}
  const file = { id: 'cap-private-test', name: 'Cap — espace personnel' }
  await page.route('https://accounts.google.com/gsi/client', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.google={accounts:{oauth2:{initTokenClient:function(config){return {requestAccessToken:function(){config.callback({access_token:'e2e-only-token',expires_in:3600,scope:'openid email profile https://www.googleapis.com/auth/drive.file'})}}},hasGrantedAllScopes:function(){return true}}}};`,
    }),
  )
  await page.route('https://openidconnect.googleapis.com/v1/userinfo', (route) =>
    route.fulfill(
      deny
        ? { status: 401, json: { error: 'denied' } }
        : { json: { sub: subject, email: `${subject}@example.com`, name: 'Timothée' } },
    ),
  )
  await page.route('https://www.googleapis.com/drive/v3/files?**', (route) =>
    route.fulfill({ json: { files: created ? [file] : [] } }),
  )
  await page.route('https://sheets.googleapis.com/v4/spreadsheets**', async (route) => {
    const request = route.request(),
      url = request.url()
    const rows = (data: { values: { userEnteredValue: { stringValue: string } }[] }[]) =>
      data.map((row) => row.values.map((cell) => cell.userEnteredValue.stringValue))
    if (request.method() === 'POST' && url.endsWith('/spreadsheets')) {
      ids.clear()
      for (const sheet of request.postDataJSON().sheets) {
        ids.set(sheet.properties.sheetId, sheet.properties.title)
        tables[sheet.properties.title] = rows(sheet.data[0].rowData)
      }
      created = true
      return route.fulfill({ json: { spreadsheetId: file.id, properties: { title: file.name } } })
    }
    if (url.includes('/values:batchGet'))
      return route.fulfill({
        json: {
          valueRanges: new URL(url).searchParams
            .getAll('ranges')
            .map((value) => value.replace(/^'|'$/g, ''))
            .map((name) => ({ range: name, values: tables[name] })),
        },
      })
    if (request.method() === 'POST' && url.endsWith(':batchUpdate')) {
      writes++
      for (const operation of request.postDataJSON().requests) {
        if (operation.duplicateSheet) {
          const { sourceSheetId, newSheetId, newSheetName } = operation.duplicateSheet
          ids.set(newSheetId, newSheetName)
          tables[newSheetName] = structuredClone(tables[ids.get(sourceSheetId)!])
        }
        if (operation.addSheet) {
          const props = operation.addSheet.properties
          ids.set(props.sheetId, props.title)
          tables[props.title] = []
        }
        if (operation.updateCells)
          tables[ids.get(operation.updateCells.range.sheetId)!] = rows(operation.updateCells.rows)
      }
      return route.fulfill({ json: { replies: [] } })
    }
    return route.fulfill({
      json: {
        spreadsheetId: file.id,
        properties: { title: file.name },
        sheets: [...ids].map(([sheetId, title]) => ({
          properties: { title, sheetId, gridProperties: { rowCount: 1000, columnCount: 26 } },
        })),
      },
    })
  })
  return {
    tables,
    get tabNames() {
      return [...ids.values()]
    },
    setLegacyRemote(state: CapState) {
      const data = encodeWorkspace(
        { ...state, mode: 'personal', planningBlocks: [] },
        'legacy-r1',
        new Date().toISOString(),
      )
      data.Metadata[2][1] = '1'
      ids.clear()
      legacySheetNames.forEach((name, id) => {
        ids.set(id, name)
        tables[name] = data[name]
      })
      delete tables.PlanningBlocks
      created = true
    },
    get writes() {
      return writes
    },
    get created() {
      return created
    },
    deny: () => {
      deny = true
    },
    switchAccount: () => {
      subject = 'second-user'
      created = false
    },
  }
}
export async function signIn(page: Page) {
  await expect(page.getByRole('heading', { name: 'Se connecter à Cap' })).toBeVisible()
  await page.getByRole('button', { name: 'Continuer avec Google' }).click()
}
