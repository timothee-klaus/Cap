import { Redis } from '@upstash/redis'
import { createHash, randomUUID } from 'node:crypto'
import type { PushJob, PushSnapshot, PushSubscriptionData } from '../../src/shared/push-contract.js'

export type DeviceRecord = {
  version: number
  revision: number
  subscription: PushSubscriptionData
  jobs: PushJob[]
  sent: string[]
}
export class PushConflict extends Error {}
export class PushStore {
  constructor(readonly redis: Redis) {}
  key(owner: string, deviceId: string) {
    return `cap:push:device:${createHash('sha256').update(owner).digest('hex')}:${deviceId}`
  }
  async get(key: string) {
    return this.redis.get<DeviceRecord>(key)
  }
  async locked<T>(key: string, operation: () => Promise<T>): Promise<T> {
    const token = randomUUID(),
      lock = `${key}:lock`
    if (!(await this.redis.set(lock, token, { nx: true, ex: 60 })))
      throw new PushConflict('Notifications en cours de mise à jour.')
    try {
      return await operation()
    } finally {
      await this.redis.eval(
        "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end",
        [lock],
        [token],
      )
    }
  }
  async save(key: string, record: DeviceRecord, now: number) {
    const remaining = record.jobs.filter(
      (job) => !record.sent.includes(job.id) && job.expiresAt > now,
    )
    const transaction = this.redis.multi().set(key, record, { ex: 30 * 86400 })
    if (remaining.length)
      transaction.zadd('cap:push:due', {
        score: Math.min(...remaining.map((job) => job.dueAt)),
        member: key,
      })
    else transaction.zrem('cap:push:due', key)
    await transaction.exec()
  }
  async replace(owner: string, snapshot: PushSnapshot, now: number) {
    const key = this.key(owner, snapshot.deviceId)
    return this.locked(key, async () => {
      const previous = await this.get(key)
      if (
        (previous?.version ?? 0) !== snapshot.version ||
        (previous && previous.revision > snapshot.revision)
      )
        throw new PushConflict('Un autre onglet a actualisé les notifications. Recharge Cap.')
      const ids = new Set(snapshot.jobs.map((job) => job.id))
      const record: DeviceRecord = {
        version: snapshot.version + 1,
        revision: snapshot.revision,
        subscription: snapshot.subscription,
        jobs: snapshot.jobs,
        sent: (previous?.sent ?? []).filter((id) => ids.has(id)),
      }
      await this.save(key, record, now)
      return record.version
    })
  }
  async remove(key: string) {
    await this.redis.multi().del(key).zrem('cap:push:due', key).exec()
  }
  async due(now: number) {
    return this.redis.zrange<string[]>('cap:push:due', 0, now, {
      byScore: true,
      count: 10,
      offset: 0,
    })
  }
}
