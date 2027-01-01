import { Redis } from '@upstash/redis'
import { Receiver } from '@upstash/qstash'
import * as webpush from 'web-push'
import { pushEnvironment } from '../server/push/config.js'
import { PushStore } from '../server/push/store.js'
import { dispatchDue } from '../server/push/dispatch.js'

export async function POST(request: Request) {
  const env = pushEnvironment()
  if (!env) return new Response('Not configured', { status: 503 })
  const body = await request.text()
  if (body.length > 1024) return new Response('Too large', { status: 413 })
  try {
    const receiver = new Receiver({
      currentSigningKey: env.QSTASH_CURRENT_SIGNING_KEY,
      nextSigningKey: env.QSTASH_NEXT_SIGNING_KEY,
    })
    if (
      !(await receiver.verify({
        signature: request.headers.get('upstash-signature') ?? '',
        body,
        url: `${env.PUSH_APP_ORIGIN}/api/push-dispatch`,
      }))
    )
      return new Response('Unauthorized', { status: 401 })
  } catch {
    return new Response('Unauthorized', { status: 401 })
  }
  try {
    const result = await dispatchDue(
      new PushStore(Redis.fromEnv()),
      (subscription, payload, ttl) =>
        webpush.sendNotification(subscription, payload, {
          TTL: ttl,
          timeout: 5000,
          vapidDetails: {
            subject: env.PUSH_VAPID_SUBJECT,
            publicKey: env.PUSH_VAPID_PUBLIC_KEY,
            privateKey: env.PUSH_VAPID_PRIVATE_KEY,
          },
        }),
      Date.now(),
    )
    return Response.json(result, {
      status: result.failed ? 503 : 200,
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch {
    return new Response('Temporarily unavailable', { status: 503 })
  }
}
