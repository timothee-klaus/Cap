import { describe, expect, it, vi } from 'vitest'
import { readGoogleUser } from './identity'
import {
  accountWorkspaceKey,
  finishLegacyRecovery,
  inspectLegacyWorkspace,
} from '../local/accounts'
import { createLocalStorage, STORAGE_KEY } from '../local/storage'
import { demoState } from '../local/demo'

describe('Google identity and account boundaries', () => {
  it('loads identity from Google with the in-memory credential', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(
          JSON.stringify({
            sub: '123',
            email: 'me@example.com',
            picture: 'https://lh3.googleusercontent.com/profile-photo',
          }),
        ),
      )
    expect(await readGoogleUser(() => 'memory-token', fetcher)).toEqual({
      sub: '123',
      email: 'me@example.com',
      picture: 'https://lh3.googleusercontent.com/profile-photo',
    })
    expect(fetcher).toHaveBeenCalledWith(
      'https://openidconnect.googleapis.com/v1/userinfo',
      expect.objectContaining({ headers: { Authorization: 'Bearer memory-token' } }),
    )
  })
  it('rejects denied and malformed identities', async () => {
    await expect(
      readGoogleUser(
        () => 'token',
        async () => new Response('{}', { status: 401 }),
      ),
    ).rejects.toThrow('vérifié')
    await expect(
      readGoogleUser(
        () => 'token',
        async () => new Response('{"email":"me@example.com"}'),
      ),
    ).rejects.toThrow('informations')
  })
  it('starts empty and isolates account records', () => {
    const first = createLocalStorage(localStorage, accountWorkspaceKey('first'))
    const second = createLocalStorage(localStorage, accountWorkspaceKey('second'))
    expect(first.read().mode).toBe('personal')
    expect(first.read().tasks).toEqual([])
    first.write({ ...demoState(), mode: 'personal' }, 0)
    expect(second.read().tasks).toEqual([])
    expect(first.read().tasks.length).toBeGreaterThan(0)
  })
  it('offers legacy recovery once and preserves its original bytes', () => {
    const raw = JSON.stringify(demoState())
    localStorage.setItem(STORAGE_KEY, raw)
    expect(inspectLegacyWorkspace(localStorage, 'first')?.mode).toBe('personal')
    finishLegacyRecovery(localStorage, 'first')
    expect(inspectLegacyWorkspace(localStorage, 'first')).toBeNull()
    expect(inspectLegacyWorkspace(localStorage, 'second')).toBeNull()
    expect(localStorage.getItem(STORAGE_KEY)).toBe(raw)
  })
})
