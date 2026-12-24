import { z } from 'zod'
import { stateSchema } from '../../shared/model'
export const GOOGLE_CONFIG_KEY = 'cap.google.v1'
export const accountGoogleConfigKey = (id: string) => `${GOOGLE_CONFIG_KEY}:${id}`
export const clientIdSchema = z
  .string()
  .trim()
  .regex(
    /^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/,
    'Indique le Client ID public d’une application Web Google, se terminant par .apps.googleusercontent.com.',
  )
export const documentSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]+$/),
  name: z.string().min(1),
})
export const googleConfigSchema = z
  .object({
    version: z.literal(1),
    clientId: z.string(),
    document: documentSchema.nullable(),
    base: stateSchema.nullable(),
    lastSyncedAt: z.iso.datetime().nullable(),
  })
  .strict()
export type GoogleConfig = z.infer<typeof googleConfigSchema>
export type GoogleDocument = z.infer<typeof documentSchema>
export const defaultGoogleConfig = (): GoogleConfig => ({
  version: 1,
  clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '',
  document: null,
  base: null,
  lastSyncedAt: null,
})
export function readGoogleConfig(storage: Pick<Storage, 'getItem'>, key = GOOGLE_CONFIG_KEY): GoogleConfig {
  const raw = storage.getItem(key)
  return raw ? googleConfigSchema.parse(JSON.parse(raw)) : defaultGoogleConfig()
}
export function saveGoogleConfig(storage: Pick<Storage, 'setItem'>, config: GoogleConfig, key = GOOGLE_CONFIG_KEY) {
  // Only this explicit schema is persisted. OAuth tokens are owned by auth.ts in memory.
  storage.setItem(key, JSON.stringify(googleConfigSchema.parse(config)))
}
