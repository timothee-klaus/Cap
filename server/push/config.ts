export function pushEnvironment() {
  const required = [
    'PUSH_APP_ORIGIN',
    'GOOGLE_CLIENT_ID',
    'PUSH_ALLOWED_GOOGLE_SUB',
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
    'QSTASH_CURRENT_SIGNING_KEY',
    'QSTASH_NEXT_SIGNING_KEY',
    'PUSH_VAPID_PUBLIC_KEY',
    'PUSH_VAPID_PRIVATE_KEY',
    'PUSH_VAPID_SUBJECT',
  ] as const
  if (required.some((name) => !process.env[name])) return null
  const env = Object.fromEntries(required.map((name) => [name, process.env[name]!])) as Record<
    (typeof required)[number],
    string
  >
  const origin = new URL(env.PUSH_APP_ORIGIN)
  if (origin.protocol !== 'https:' || origin.origin !== env.PUSH_APP_ORIGIN)
    throw new Error('Invalid push origin')
  return env
}
