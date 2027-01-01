// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import type { Redis } from '@upstash/redis'
import { PushConflict, PushStore } from './store'
import { dispatchDue } from './dispatch'
import { googleSubject } from './auth'
import { pushSnapshotSchema } from '../../src/shared/push-contract'
import { buildPushJobs } from '../../src/integrations/push/schedule'
import { emptyState } from '../../src/integrations/local/demo'
import { defaultReminders } from '../../src/features/tracking/reminders'
import { POST as dispatchRequest } from '../../api/push-dispatch'
import { GET as configurationRequest, POST as snapshotRequest } from '../../api/push'

class MemoryRedis {
  values = new Map<string, unknown>()
  queue = new Map<string, number>()
  async get(key: string) {
    return structuredClone(this.values.get(key) ?? null)
  }
  async set(key: string, value: unknown, options?: { nx?: boolean }) {
    if (options?.nx && this.values.has(key)) return null
    this.values.set(key, structuredClone(value))
    return 'OK'
  }
  async eval(_script: string, keys: string[], values: string[]) {
    if (this.values.get(keys[0]) === values[0]) this.values.delete(keys[0])
    return 1
  }
  multi() {
    const operations: (() => void)[] = []
    const chain = {
      set: (key: string, value: unknown) => {
        operations.push(() => {
          this.values.set(key, structuredClone(value))
        })
        return chain
      },
      zadd: (_key: string, entry: { score: number; member: string }) => {
        operations.push(() => {
          this.queue.set(entry.member, entry.score)
        })
        return chain
      },
      zrem: (_key: string, member: string) => {
        operations.push(() => {
          this.queue.delete(member)
        })
        return chain
      },
      del: (key: string) => {
        operations.push(() => {
          this.values.delete(key)
        })
        return chain
      },
      exec: async () => {
        operations.forEach((operation) => operation())
      },
    }
    return chain
  }
  async zrange(_key: string, _start: number, end: number) {
    return [...this.queue]
      .filter(([, score]) => score <= end)
      .sort((a, b) => a[1] - b[1])
      .map(([key]) => key)
      .slice(0, 10)
  }
}
const subscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/opaque-device',
  keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
}
const snapshot = (dueAt = 1000) => ({
  deviceId: crypto.randomUUID(),
  version: 0,
  revision: 1,
  subscription,
  jobs: [
    {
      id: 'slot-1',
      dueAt,
      expiresAt: dueAt + 600000,
      title: 'Lecture',
      body: 'Mon livre',
      url: '/planning' as const,
    },
  ],
})
const makeStore = () => new PushStore(new MemoryRedis() as unknown as Redis)
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('durable reminders while the application is closed', () => {
  it('delivers from stored data alone, never before the due time, and deduplicates scheduler retries', async () => {
    const store = makeStore(),
      input = snapshot(),
      deliver = vi.fn().mockResolvedValue({})
    await store.replace('account-a', input, 0)
    expect(await dispatchDue(store, deliver, 999)).toEqual({ delivered: 0, failed: 0 })
    expect(await dispatchDue(store, deliver, 1000)).toEqual({ delivered: 1, failed: 0 })
    expect(JSON.parse(deliver.mock.calls[0][1])).toMatchObject({
      title: 'Lecture',
      url: '/planning',
    })
    expect(await dispatchDue(store, deliver, 2000)).toEqual({ delivered: 0, failed: 0 })
    expect(deliver).toHaveBeenCalledTimes(1)
  })
  it('atomically replaces schedules so a pause/deletion/move cancels obsolete reminders', async () => {
    const store = makeStore(),
      input = snapshot(),
      deliver = vi.fn()
    await store.replace('owner', input, 0)
    await store.replace('owner', { ...input, version: 1, revision: 2, jobs: [] }, 500)
    await dispatchDue(store, deliver, 2000)
    expect(deliver).not.toHaveBeenCalled()
    await expect(store.replace('owner', input, 2000)).rejects.toBeInstanceOf(PushConflict)
    await store.replace(
      'owner',
      {
        ...input,
        version: 2,
        revision: 3,
        jobs: [{ ...input.jobs[0], id: 'moved-slot', dueAt: 3000 }],
      },
      2000,
    )
    await dispatchDue(store, deliver, 2999)
    expect(deliver).not.toHaveBeenCalled()
    await dispatchDue(store, deliver, 3000)
    expect(deliver).toHaveBeenCalledTimes(1)
  })
  it('isolates owners even when a device UUID is reused and rejects stale local revisions', async () => {
    const store = makeStore(),
      input = snapshot()
    await store.replace('a', input, 0)
    expect(await store.get(store.key('b', input.deviceId))).toBeNull()
    await store.remove(store.key('b', input.deviceId))
    expect(await store.get(store.key('a', input.deviceId))).not.toBeNull()
    await expect(
      store.replace('a', { ...input, version: 1, revision: 0 }, 0),
    ).rejects.toBeInstanceOf(PushConflict)
  })
  it('retains transient failures for retry, removes expired subscriptions, and skips stale alerts', async () => {
    const store = makeStore(),
      input = snapshot()
    await store.replace('owner', input, 0)
    const deliver = vi.fn().mockRejectedValueOnce({ statusCode: 503 }).mockResolvedValueOnce({})
    expect(await dispatchDue(store, deliver, 1000)).toEqual({ delivered: 0, failed: 1 })
    expect(await dispatchDue(store, deliver, 2000)).toEqual({ delivered: 1, failed: 0 })
    const second = snapshot()
    await store.replace('owner', second, 0)
    await dispatchDue(store, vi.fn().mockRejectedValue({ statusCode: 410 }), 2000)
    expect(await store.get(store.key('owner', second.deviceId))).toBeNull()
    const third = snapshot()
    await store.replace('owner', third, 0)
    const stale = vi.fn()
    await dispatchDue(store, stale, third.jobs[0].expiresAt)
    expect(stale).not.toHaveBeenCalled()
  })
  it('serializes concurrent dispatcher invocations', async () => {
    const store = makeStore(),
      input = snapshot()
    await store.replace('owner', input, 0)
    const deliver = vi
      .fn()
      .mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 10)))
    await Promise.all([dispatchDue(store, deliver, 1000), dispatchDue(store, deliver, 1000)])
    expect(deliver).toHaveBeenCalledTimes(1)
  })
})

describe('push boundary validation and Google authorization', () => {
  it('accepts only recognized HTTPS push services, bounded jobs and unique IDs', () => {
    const input = snapshot()
    expect(pushSnapshotSchema.safeParse(input).success).toBe(true)
    for (const endpoint of [
      'https://localhost/private',
      'http://fcm.googleapis.com/a',
      'https://fcm.googleapis.com.evil/a',
      'https://user:pass@fcm.googleapis.com/a',
    ])
      expect(
        pushSnapshotSchema.safeParse({ ...input, subscription: { ...subscription, endpoint } })
          .success,
      ).toBe(false)
    expect(
      pushSnapshotSchema.safeParse({ ...input, jobs: [input.jobs[0], input.jobs[0]] }).success,
    ).toBe(false)
    expect(
      pushSnapshotSchema.safeParse({
        ...input,
        jobs: [{ ...input.jobs[0], url: 'https://elsewhere.example' }],
      }).success,
    ).toBe(false)
  })
  it('checks token audience and subject through Google before accepting an account', async () => {
    const request = (token: string) =>
      new Request('https://cap.example/api/push', { headers: { Authorization: `Bearer ${token}` } })
    const accepted = vi
      .fn()
      .mockResolvedValue(Response.json({ aud: 'cap-client', sub: 'owner', expires_in: 3600 }))
    expect(await googleSubject(request('known-valid-test-token'), 'cap-client', accepted)).toBe(
      'owner',
    )
    const wrongApp = vi
      .fn()
      .mockResolvedValue(Response.json({ aud: 'different-client', sub: 'owner', expires_in: 3600 }))
    await expect(googleSubject(request('other-app-token'), 'cap-client', wrongApp)).rejects.toThrow(
      'UNAUTHORIZED',
    )
    await expect(
      googleSubject(new Request('https://cap.example'), 'cap-client', accepted),
    ).rejects.toThrow('UNAUTHORIZED')
  })
  it('fails closed when service configuration is absent or a scheduler request has no valid signature', async () => {
    vi.stubEnv('PUSH_APP_ORIGIN', '')
    expect(
      await (await configurationRequest(new Request('https://cap.example/api/push'))).json(),
    ).toEqual({ enabled: false })
    expect(
      (await snapshotRequest(new Request('https://cap.example/api/push', { method: 'POST' })))
        .status,
    ).toBe(503)
    for (const name of [
      'GOOGLE_CLIENT_ID',
      'PUSH_ALLOWED_GOOGLE_SUB',
      'UPSTASH_REDIS_REST_URL',
      'UPSTASH_REDIS_REST_TOKEN',
      'QSTASH_CURRENT_SIGNING_KEY',
      'QSTASH_NEXT_SIGNING_KEY',
      'PUSH_VAPID_PUBLIC_KEY',
      'PUSH_VAPID_PRIVATE_KEY',
      'PUSH_VAPID_SUBJECT',
    ])
      vi.stubEnv(name, 'test-only')
    vi.stubEnv('PUSH_APP_ORIGIN', 'https://cap.example')
    expect(
      (
        await dispatchRequest(
          new Request('https://cap.example/api/push-dispatch', { method: 'POST', body: '{}' }),
        )
      ).status,
    ).toBe(401)
    expect(
      (
        await snapshotRequest(
          new Request('https://cap.example/api/push', {
            method: 'POST',
            headers: { Origin: 'https://different.example' },
          }),
        )
      ).status,
    ).toBe(403)
  })
})

describe('device schedule compilation', () => {
  it('uses planning times rather than deadlines, excludes pauses, and reschedules a confirmed check-in', () => {
    const state = emptyState(),
      now = new Date(2026, 11, 31, 10, 0).getTime()
    state.planningBlocks = [
      {
        id: crypto.randomUUID(),
        createdAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString(),
        title: 'Pause',
        kind: 'break',
        taskId: null,
        planningDate: '2026-12-31',
        startTime: '11:00',
        durationMinutes: 10,
        status: 'planned',
      },
    ]
    expect(buildPushJobs(state, defaultReminders, {}, now)[0].dueAt).toBe(
      new Date(2026, 11, 31, 11, 0).getTime(),
    )
    state.sessions = [
      {
        id: crypto.randomUUID(),
        taskId: crypto.randomUUID(),
        createdAt: new Date(now).toISOString(),
        updatedAt: new Date(now).toISOString(),
        startedAt: new Date(now).toISOString(),
        endedAt: null,
        note: '',
        segments: [{ start: new Date(now).toISOString(), end: null }],
      },
    ]
    const jobs = buildPushJobs(state, defaultReminders, {}, now)
    expect(jobs[0].dueAt).toBe(now + 25 * 60000)
    const key = `session:${state.sessions[0].id}:${state.sessions[0].segments[0].start}`
    const afterConfirmation = buildPushJobs(
      state,
      defaultReminders,
      { [key]: now + 26 * 60000 },
      now + 26 * 60000,
    )
    expect(afterConfirmation[0].dueAt).toBe(now + 51 * 60000)
    expect(afterConfirmation[0].id).not.toBe(jobs[0].id)
    state.sessions[0].segments[0].end = new Date(now + 1000).toISOString()
    expect(buildPushJobs(state, defaultReminders, {}, now)).toHaveLength(1)
  })
})

describe('service worker without any application window', () => {
  function worker() {
    const listeners = new Map<string, (event: unknown) => void>()
    const showNotification = vi.fn().mockResolvedValue(undefined)
    const openWindow = vi.fn().mockResolvedValue(undefined)
    const self = {
      registration: { showNotification },
      location: { origin: 'https://cap.example' },
      clients: { matchAll: vi.fn().mockResolvedValue([]), openWindow },
      addEventListener: (name: string, listener: (event: unknown) => void) =>
        listeners.set(name, listener),
    }
    runInNewContext(readFileSync('public/notifications-sw.js', 'utf8'), { self, URL, Date })
    async function event(name: string, fields: Record<string, unknown>) {
      const work: Promise<unknown>[] = []
      listeners.get(name)!({
        ...fields,
        waitUntil: (promise: Promise<unknown>) => work.push(promise),
      })
      await Promise.all(work)
    }
    return { self, showNotification, openWindow, event }
  }
  it('shows a received push using only the worker, without document or page timers', async () => {
    const runtime = worker()
    await runtime.event('push', {
      data: {
        json: () => ({
          title: 'Lecture',
          body: 'Ton créneau commence',
          tag: 'cap:one',
          url: '/planning',
          expiresAt: Date.now() + 100000,
        }),
      },
    })
    expect(runtime.showNotification).toHaveBeenCalledWith(
      'Lecture',
      expect.objectContaining({ body: 'Ton créneau commence', data: { url: '/planning' } }),
    )
    await runtime.event('push', {
      data: { json: () => ({ title: 'Trop tard', expiresAt: Date.now() - 1 }) },
    })
    expect(runtime.showNotification).toHaveBeenCalledTimes(1)
  })
  it('opens only a local destination on click when all Cap windows are closed', async () => {
    const runtime = worker(),
      close = vi.fn()
    await runtime.event('notificationclick', {
      notification: { close, data: { url: '/planning' } },
    })
    expect(close).toHaveBeenCalled()
    expect(runtime.openWindow).toHaveBeenCalledWith('/planning')
    await runtime.event('notificationclick', {
      notification: { close, data: { url: 'https://unrelated.example' } },
    })
    expect(runtime.openWindow).toHaveBeenLastCalledWith('/')
  })
})
