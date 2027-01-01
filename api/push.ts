import { Redis } from '@upstash/redis'
import { z } from 'zod'
import { pushSnapshotSchema } from '../src/shared/push-contract.js'
import { pushEnvironment } from '../server/push/config.js'
import { googleSubject } from '../server/push/auth.js'
import { PushConflict, PushStore } from '../server/push/store.js'

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
export async function GET(request: Request) {
  const env = pushEnvironment()
  if (!env) return json({ enabled: false })
  const device = new URL(request.url).searchParams.get('deviceId')
  if (!device) return json({ enabled: true, publicKey: env.PUSH_VAPID_PUBLIC_KEY })
  try {
    const owner = await googleSubject(request, env.GOOGLE_CLIENT_ID)
    if (
      !env.PUSH_ALLOWED_GOOGLE_SUB.split(',')
        .map((value) => value.trim())
        .includes(owner)
    )
      return json({ error: 'FORBIDDEN' }, 403)
    const deviceId = z.uuid().parse(device)
    const store = new PushStore(Redis.fromEnv())
    const record = await store.get(store.key(owner, deviceId))
    return json({ version: record?.version ?? 0 })
  } catch {
    return json({ error: 'UNAUTHORIZED' }, 401)
  }
}
export async function POST(request: Request) {
  const env = pushEnvironment()
  if (!env) return json({ error: 'NOT_CONFIGURED' }, 503)
  if (request.headers.get('origin') !== env.PUSH_APP_ORIGIN)
    return json({ error: 'FORBIDDEN' }, 403)
  let owner: string
  try {
    owner = await googleSubject(request, env.GOOGLE_CLIENT_ID)
  } catch {
    return json({ error: 'UNAUTHORIZED' }, 401)
  }
  if (
    !env.PUSH_ALLOWED_GOOGLE_SUB.split(',')
      .map((value) => value.trim())
      .includes(owner)
  )
    return json({ error: 'FORBIDDEN' }, 403)
  try {
    const text = await request.text()
    if (text.length > 400000) return json({ error: 'TOO_LARGE' }, 413)
    const body = JSON.parse(text)
    const store = new PushStore(Redis.fromEnv())
    const rateKey = `cap:push:rate:${store.key(owner, 'request')}:${Math.floor(Date.now() / 60000)}`
    const count = await store.redis.incr(rateKey)
    if (count === 1) await store.redis.expire(rateKey, 120)
    if (count > 60) return json({ error: 'RATE_LIMITED' }, 429)
    if (body.action === 'remove') {
      const { deviceId } = z
        .object({ action: z.literal('remove'), deviceId: z.uuid() })
        .strict()
        .parse(body)
      await store.locked(store.key(owner, deviceId), () => store.remove(store.key(owner, deviceId)))
      return json({ removed: true })
    }
    const snapshot = pushSnapshotSchema.parse(body)
    if (snapshot.jobs.some((job) => job.dueAt > Date.now() + 366 * 86400000))
      return json({ error: 'DATE_TOO_FAR' }, 400)
    return json({ version: await store.replace(owner, snapshot, Date.now()) })
  } catch (error) {
    if (error instanceof PushConflict) return json({ error: 'CONFLICT' }, 409)
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      return json({ error: 'INVALID_REQUEST' }, 400)
    return json({ error: 'TEMPORARILY_UNAVAILABLE' }, 503)
  }
}
