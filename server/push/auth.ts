import { createHash } from 'node:crypto'
import { z } from 'zod'

const cache = new Map<string, { sub: string; until: number }>()
export async function googleSubject(
  request: Request,
  clientId: string,
  fetcher: typeof fetch = fetch,
) {
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/)?.[1]
  if (!token || token.length > 4096) throw new Error('UNAUTHORIZED')
  const key = createHash('sha256').update(`${clientId}:${token}`).digest('hex')
  const cached = cache.get(key)
  if (cached && cached.until > Date.now()) return cached.sub
  const info = await fetcher(
    `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`,
    { signal: AbortSignal.timeout(10000), redirect: 'error' },
  )
  if (!info.ok) throw new Error('UNAUTHORIZED')
  const payload = z
    .object({
      aud: z.string(),
      sub: z.string().regex(/^[a-zA-Z0-9_-]{1,255}$/),
      expires_in: z.coerce.number().positive(),
    })
    .parse(await info.json())
  if (payload.aud !== clientId) throw new Error('UNAUTHORIZED')
  if (cache.size > 1000) cache.clear()
  cache.set(key, { sub: payload.sub, until: Date.now() + Math.min(60, payload.expires_in) * 1000 })
  return payload.sub
}
