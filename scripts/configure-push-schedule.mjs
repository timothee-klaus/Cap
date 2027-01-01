import { Client } from '@upstash/qstash'
import process from 'node:process'
import { URL } from 'node:url'
if (!process.env.QSTASH_TOKEN || !process.env.PUSH_APP_ORIGIN)
  throw new Error('QSTASH_TOKEN et PUSH_APP_ORIGIN sont nécessaires.')
const origin = new URL(process.env.PUSH_APP_ORIGIN)
if (origin.protocol !== 'https:' || origin.origin !== process.env.PUSH_APP_ORIGIN)
  throw new Error('PUSH_APP_ORIGIN doit être une origine HTTPS sans chemin.')
const response = await new Client({ token: process.env.QSTASH_TOKEN }).schedules.create({
  destination: `${origin.origin}/api/push-dispatch`,
  cron: '*/2 * * * *',
  scheduleId: 'cap-push-dispatch',
  body: '{}',
  retries: 2,
})
process.stdout.write(`Planification configurée : ${response.scheduleId}.\n`)
