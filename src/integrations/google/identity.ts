import { z } from 'zod'
export const googleUserSchema = z.object({
  sub: z.string().regex(/^[a-zA-Z0-9_-]{1,255}$/),
  email: z.email(),
  name: z.string().optional(),
  picture: z
    .url()
    .refine((value) => new URL(value).protocol === 'https:')
    .optional()
    .catch(undefined),
})
export type GoogleUser = z.infer<typeof googleUserSchema>
export async function readGoogleUser(
  getToken: () => string,
  fetcher: typeof fetch = fetch,
): Promise<GoogleUser> {
  const response = await fetcher('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${getToken()}` },
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok)
    throw new Error('Ton compte Google n’a pas pu être vérifié. Réessaie la connexion.')
  const result = googleUserSchema.safeParse(await response.json())
  if (!result.success)
    throw new Error('Google n’a pas renvoyé les informations nécessaires pour ouvrir ton espace.')
  return result.data
}
