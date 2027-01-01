import type { PushStore } from './store.js'
import { PushConflict } from './store.js'
import type { PushSubscriptionData } from '../../src/shared/push-contract.js'

export type DeliverPush = (
  subscription: PushSubscriptionData,
  payload: string,
  ttl: number,
) => Promise<unknown>
export async function dispatchDue(store: PushStore, deliver: DeliverPush, now: number) {
  let delivered = 0,
    failed = 0
  const keys = await store.due(now)
  // Five devices at a time, with bounded batches and sender timeouts.
  for (let offset = 0; offset < keys.length; offset += 5)
    await Promise.all(
      keys.slice(offset, offset + 5).map(async (key) => {
        try {
          await store.locked(key, async () => {
            const record = await store.get(key)
            if (!record) {
              await store.remove(key)
              return
            }
            const pending = record.jobs
              .filter(
                (job) => job.dueAt <= now && job.expiresAt > now && !record.sent.includes(job.id),
              )
              .slice(0, 3)
            for (const job of pending) {
              try {
                await deliver(
                  record.subscription,
                  JSON.stringify({
                    title: job.title,
                    body: job.body,
                    tag: `cap:${job.id}`,
                    url: job.url,
                    expiresAt: job.expiresAt,
                  }),
                  Math.max(1, Math.min(3600, Math.floor((job.expiresAt - now) / 1000))),
                )
                record.sent.push(job.id)
                delivered++
              } catch (error) {
                const status = (error as { statusCode?: number }).statusCode
                if (status === 404 || status === 410) {
                  await store.remove(key)
                  return
                }
                failed++
                // Leave unsent jobs in the durable queue for the next signed tick.
                break
              }
            }
            record.version++
            await store.save(key, record, now)
          })
        } catch (error) {
          if (!(error instanceof PushConflict)) failed++
        }
      }),
    )
  return { delivered, failed }
}
