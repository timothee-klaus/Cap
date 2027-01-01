import { z } from 'zod'

const pushHost = (hostname: string) =>
  ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(
    hostname,
  ) || hostname.endsWith('.notify.windows.com')
export const subscriptionSchema = z
  .object({
    endpoint: z
      .url()
      .max(4096)
      .refine((value) => {
        const url = new URL(value)
        return (
          url.protocol === 'https:' &&
          !url.username &&
          !url.password &&
          !url.port &&
          pushHost(url.hostname)
        )
      }, 'Service push non reconnu.'),
    keys: z
      .object({
        p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
        auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
      })
      .strict(),
  })
  .strict()
export const pushJobSchema = z
  .object({
    id: z.string().min(1).max(240),
    dueAt: z.number().int().nonnegative(),
    expiresAt: z.number().int().positive(),
    title: z.string().min(1).max(180),
    body: z.string().max(180),
    url: z.enum(['/', '/planning']),
  })
  .strict()
  .refine((job) => job.expiresAt > job.dueAt)
export const pushSnapshotSchema = z
  .object({
    deviceId: z.uuid(),
    version: z.number().int().min(0),
    revision: z.number().int().min(0),
    subscription: subscriptionSchema,
    jobs: z.array(pushJobSchema).max(1000),
  })
  .strict()
  .refine((snapshot) => new Set(snapshot.jobs.map((job) => job.id)).size === snapshot.jobs.length)
export type PushJob = z.infer<typeof pushJobSchema>
export type PushSubscriptionData = z.infer<typeof subscriptionSchema>
export type PushSnapshot = z.infer<typeof pushSnapshotSchema>
