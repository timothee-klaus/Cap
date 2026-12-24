import { z } from 'zod'
import { type CapState } from '../../shared/model'
import { cellRows, decodeWorkspace, encodeWorkspace, sheetNames, type SheetName } from './format'
import { documentSchema, type GoogleDocument } from './config'

const sheetSchema = z.object({
  properties: z.object({
    sheetId: z.number().int(),
    title: z.string(),
    gridProperties: z.object({ rowCount: z.number().int(), columnCount: z.number().int() }),
  }),
})
const spreadsheetSchema = z.object({
  spreadsheetId: z.string(),
  properties: z.object({ title: z.string() }),
  sheets: z.array(sheetSchema),
})
const valuesSchema = z.object({
  valueRanges: z.array(z.object({ values: z.array(z.array(z.unknown())).optional() })),
})
type Layout = Record<
  SheetName,
  { sheetId: number; rowCount: number; columnCount: number; usedRows: number }
>
export type RemoteSnapshot = {
  document: GoogleDocument
  state: CapState
  revision: string
  updatedAt: string
  layout: Layout
}

export class GoogleApiError extends Error {
  status: number
  constructor(status: number) {
    const message =
      status === 401
        ? 'Ta connexion Google a expiré. Reconnecte-toi pour continuer.'
        : status === 403
          ? 'Google refuse l’accès. Vérifie que les API Sheets et Drive sont activées et que ce document est autorisé pour Cap.'
          : status === 404
            ? 'Ce document est introuvable ou n’est pas accessible avec ce compte Google.'
            : status === 429
              ? 'Google a atteint sa limite de requêtes. Attends un moment puis réessaie.'
              : `Google n’a pas pu terminer l’opération (erreur ${status}). Relis le document avant de réessayer.`
    super(message)
    this.status = status
  }
}
export class NotCapDocumentError extends Error {}
export function createSheetsApi(
  getToken: () => string,
  onUnauthorized: () => void,
  fetcher: typeof fetch = fetch,
) {
  async function request(url: string, init: RequestInit = {}): Promise<unknown> {
    const accessToken = getToken()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    try {
      const response = await fetcher(url, {
        ...init,
        signal: controller.signal,
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      })
      if (!response.ok) {
        if (response.status === 401) onUnauthorized()
        throw new GoogleApiError(response.status)
      }
      return await response.json()
    } catch (error) {
      if (error instanceof GoogleApiError) throw error
      // eslint-disable-next-line preserve-caught-error -- Network errors are deliberately sanitized so request/token details cannot escape.
      throw new Error(
        'Google est injoignable ou sa réponse n’est pas lisible. Tes données locales sont conservées. Si un envoi avait commencé, relis le document avant de recommencer.',
      )
    } finally {
      clearTimeout(timer)
    }
  }
  async function read(documentId: string): Promise<RemoteSnapshot> {
    const id = documentSchema.shape.id.parse(documentId)
    const fields =
      'spreadsheetId,properties(title),sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))'
    const meta = spreadsheetSchema.parse(
      await request(
        `https://sheets.googleapis.com/v4/spreadsheets/${id}?${new URLSearchParams({ fields })}`,
      ),
    )
    const query = new URLSearchParams({
      majorDimension: 'ROWS',
      valueRenderOption: 'UNFORMATTED_VALUE',
    })
    for (const name of sheetNames) query.append('ranges', `'${name}'`)
    if (sheetNames.some((name) => !meta.sheets.some((s) => s.properties.title === name))) {
      const looksLikeCap =
        meta.sheets.some((s) => s.properties.title === 'Metadata') ||
        meta.sheets.filter((s) => sheetNames.some((name) => name === s.properties.title)).length > 1
      if (looksLikeCap)
        throw new Error(
          'Un document Cap semble incomplet. Ses données sont conservées ; vérifie ses quatre onglets avant de continuer.',
        )
      throw new NotCapDocumentError(
        'Ce document ne contient pas les onglets Cap attendus. Il ne sera pas modifié.',
      )
    }
    const response = valuesSchema.parse(
      await request(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values:batchGet?${query}`),
    )
    if (response.valueRanges.length !== sheetNames.length)
      throw new Error(
        'Google a renvoyé un document incomplet. Aucune donnée locale n’a été remplacée.',
      )
    const tables = Object.fromEntries(
      sheetNames.map((name, i) => [name, response.valueRanges[i].values ?? []]),
    ) as Record<SheetName, unknown[][]>
    const decoded = decodeWorkspace(tables)
    const layout = Object.fromEntries(
      sheetNames.map((name) => {
        const props = meta.sheets.find((s) => s.properties.title === name)!.properties
        return [
          name,
          { sheetId: props.sheetId, ...props.gridProperties, usedRows: tables[name].length },
        ]
      }),
    ) as Layout
    return { document: { id: meta.spreadsheetId, name: meta.properties.title }, ...decoded, layout }
  }
  return {
    read,
    async list(): Promise<GoogleDocument[]> {
      const result: GoogleDocument[] = []
      let pageToken = ''
      do {
        const params = new URLSearchParams({
          q: "mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false and 'me' in owners",
          fields: 'files(id,name),nextPageToken',
          pageSize: '100',
          orderBy: 'modifiedTime desc',
        })
        if (pageToken) params.set('pageToken', pageToken)
        const response = z
          .object({ files: z.array(documentSchema), nextPageToken: z.string().optional() })
          .parse(await request(`https://www.googleapis.com/drive/v3/files?${params}`))
        result.push(...response.files)
        pageToken = response.nextPageToken ?? ''
        if (result.length >= 1000 && pageToken)
          throw new Error(
            'Plus de 1 000 documents sont autorisés pour ce client. Utilise une configuration Google dédiée à Cap.',
          )
      } while (pageToken)
      return result
    },
    async create(state: CapState, name: string): Promise<GoogleDocument> {
      const revision = crypto.randomUUID(),
        now = new Date().toISOString()
      const tables = encodeWorkspace(state, revision, now)
      const body = {
        properties: { title: name.trim() || 'Cap', locale: 'fr_FR' },
        sheets: sheetNames.map((title, i) => ({
          properties: {
            sheetId: i,
            title,
            gridProperties: {
              rowCount: Math.max(1000, tables[title].length),
              columnCount: Math.max(26, tables[title][0].length),
              frozenRowCount: 1,
            },
          },
          data: [
            {
              startRow: 0,
              startColumn: 0,
              rowData: cellRows(tables[title]).map((row, j) =>
                j === 0
                  ? {
                      values: row.values.map((value) => ({
                        ...value,
                        userEnteredFormat: { textFormat: { bold: true } },
                      })),
                    }
                  : row,
              ),
            },
          ],
        })),
      }
      const response = z
        .object({
          spreadsheetId: documentSchema.shape.id,
          properties: z.object({ title: z.string() }),
        })
        .parse(
          await request('https://sheets.googleapis.com/v4/spreadsheets', {
            method: 'POST',
            body: JSON.stringify(body),
          }),
        )
      return { id: response.spreadsheetId, name: response.properties.title }
    },
    async write(previous: RemoteSnapshot, state: CapState): Promise<string> {
      const revision = crypto.randomUUID(),
        now = new Date().toISOString()
      const tables = encodeWorkspace(state, revision, now)
      const requests: unknown[] = []
      for (const name of sheetNames) {
        const sheet = previous.layout[name]
        const rows = tables[name]
        const endRowIndex = Math.max(sheet.usedRows, rows.length)
        if (endRowIndex > sheet.rowCount || rows[0].length > sheet.columnCount)
          requests.push({
            updateSheetProperties: {
              properties: {
                sheetId: sheet.sheetId,
                gridProperties: {
                  rowCount: Math.max(sheet.rowCount, endRowIndex),
                  columnCount: Math.max(sheet.columnCount, rows[0].length),
                },
              },
              fields: 'gridProperties.rowCount,gridProperties.columnCount',
            },
          })
        requests.push({
          updateCells: {
            range: {
              sheetId: sheet.sheetId,
              startRowIndex: 0,
              endRowIndex,
              startColumnIndex: 0,
              endColumnIndex: rows[0].length,
            },
            rows: cellRows(rows),
            fields: 'userEnteredValue',
          },
        })
      }
      // One Sheets batch updates all collections and metadata together; other tabs are untouched.
      await request(
        `https://sheets.googleapis.com/v4/spreadsheets/${previous.document.id}:batchUpdate`,
        { method: 'POST', body: JSON.stringify({ requests }) },
      )
      return revision
    },
  }
}
export type SheetsApi = ReturnType<typeof createSheetsApi>
