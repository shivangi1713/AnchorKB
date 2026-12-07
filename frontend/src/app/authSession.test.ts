import { describe, expect, it, vi } from 'vitest'
import { ApiError, createApiClient } from '../api/client'
import { createAuthSession } from './authSession'
import { createQueryClient, queryKeys } from './query'

const credentials = { email: 'demo@example.com', password: '  demo-password  ' }
const user = {
  id: '02d63fcb-1936-456d-ade3-9b0c683e6397',
  email: credentials.email,
  created_at: '2026-12-07T00:00:00Z',
}
const requestId = '14d2fe61-9ad4-4113-9d44-7f588963fa60'
const csrf = 'a'.repeat(64)
const result = { data: { user, csrf_token: csrf }, request_id: requestId }

function deferred<T>() {
  let resolve!: (result: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function setup() {
  type Api = ReturnType<typeof createApiClient>
  const api = {
    me: vi.fn<Api['me']>().mockResolvedValue(result),
    login: vi.fn<Api['login']>().mockResolvedValue(result),
    register: vi.fn<Api['register']>().mockResolvedValue({ data: user, request_id: requestId }),
    logout: vi.fn<Api['logout']>().mockResolvedValue(undefined),
  }
  const query = createQueryClient()
  return { api, query, session: createAuthSession(api, query) }
}

const error = (status: number | null) => new ApiError('Test error', status)

describe('authentication lifecycle', () => {
  it('registers with the exact password and leaves the session signed out', async () => {
    const { api, session } = setup()
    api.me.mockRejectedValueOnce(error(401))
    await session.restore()
    await expect(session.authenticate('register', credentials)).resolves.toEqual(user)
    expect(api.register).toHaveBeenCalledWith(credentials)
    expect(api.login).not.toHaveBeenCalled()
    expect(session.getSnapshot().kind).toBe('signed-out')
  })

  it('handles a duplicate account and permits a new explicit attempt', async () => {
    const { api, session } = setup()
    api.me.mockRejectedValueOnce(error(401))
    api.register.mockRejectedValueOnce(error(409))
    await session.restore()
    await expect(session.authenticate('register', credentials)).rejects.toMatchObject({ status: 409 })
    await expect(session.authenticate('register', credentials)).resolves.toEqual(user)
  })

  it('guards duplicate submissions across both forms', async () => {
    const { api, session } = setup()
    const pending = deferred<typeof result>()
    api.me.mockRejectedValueOnce(error(401))
    api.login.mockReturnValueOnce(pending.promise)
    await session.restore()
    const first = session.authenticate('login', credentials)
    expect(session.getSnapshot().kind).toBe('signing-in')
    await expect(session.authenticate('login', credentials)).resolves.toBeUndefined()
    await expect(session.authenticate('register', credentials)).resolves.toBeUndefined()
    pending.resolve(result)
    await expect(first).resolves.toEqual(user)
    expect(api.login).toHaveBeenCalledExactlyOnceWith(credentials)
    expect(api.register).not.toHaveBeenCalled()
    expect(session.getSnapshot()).toMatchObject({ kind: 'authenticated', user })
  })

  it.each([401, 429, 503])('handles sign-in status %i without establishing a session', async status => {
    const { api, session } = setup()
    api.me.mockRejectedValueOnce(error(401))
    api.login.mockRejectedValueOnce(error(status))
    await session.restore()
    await expect(session.authenticate('login', credentials)).rejects.toMatchObject({ status })
    expect(session.getSnapshot().kind).toBe('signed-out')
  })

  it('rejects a malformed login success and restores only after an explicit check', async () => {
    const { api, session } = setup()
    api.me.mockRejectedValueOnce(error(401))
    api.login.mockResolvedValueOnce({ ...result, data: { ...result.data, csrf_token: 'invalid' } })
    await session.restore()
    await expect(session.authenticate('login', credentials)).rejects.toBeInstanceOf(ApiError)
    expect(session.getSnapshot().kind).toBe('restore-error')
    await session.restore()
    expect(session.getSnapshot().kind).toBe('authenticated')
  })

  it.each([null, 503, 429])('keeps a session-check failure recoverable (%s)', async status => {
    const { api, session } = setup()
    api.me.mockRejectedValueOnce(error(status))
    await session.restore()
    expect(session.getSnapshot()).toMatchObject({ kind: 'restore-error', error: { status } })
    await session.restore()
    expect(session.getSnapshot()).toMatchObject({ kind: 'authenticated', user })
  })

  it('rejects two out-of-order restore outcomes after a newer login or logout', async () => {
    const { api, session } = setup()
    const oldest = deferred<typeof result>()
    const older = deferred<typeof result>()
    api.me.mockReturnValueOnce(oldest.promise).mockReturnValueOnce(older.promise).mockRejectedValueOnce(error(401))
    const first = session.restore()
    const signal = api.me.mock.calls[0][0]?.signal
    const second = session.restore()
    expect(signal?.aborted).toBe(true)
    await session.restore()
    await session.authenticate('login', credentials)
    oldest.reject(error(401))
    await first
    expect(session.getSnapshot().kind).toBe('authenticated')
    await session.logout()
    older.resolve(result)
    await second
    expect(session.getSnapshot().kind).toBe('signed-out')
  })

  it('holds sign-out until an older cookie-setting login has settled', async () => {
    const { api, session } = setup()
    const oldLogin = deferred<typeof result>()
    const revocation = deferred<undefined>()
    api.me.mockRejectedValueOnce(error(401))
    api.login.mockReturnValueOnce(oldLogin.promise)
    api.logout.mockImplementationOnce(() => revocation.promise)
    await session.restore()
    const signingIn = session.authenticate('login', credentials)
    const signingOut = session.logout()
    expect(session.getSnapshot().kind).toBe('signing-out')
    expect(api.logout).not.toHaveBeenCalled()
    await expect(session.authenticate('login', credentials)).resolves.toBeUndefined()
    oldLogin.resolve(result)
    await expect(signingIn).resolves.toBeUndefined()
    await vi.waitFor(() => expect(api.logout).toHaveBeenCalledExactlyOnceWith({ csrfToken: csrf }))
    expect(session.getSnapshot().kind).toBe('signing-out')
    revocation.resolve(undefined)
    await signingOut
    expect(session.getSnapshot().kind).toBe('signed-out')
  })

  it('waits for the write lane and recovers when an old login response timed out', async () => {
    const { api, session } = setup()
    const oldLogin = deferred<typeof result>()
    api.me.mockRejectedValueOnce(error(401)).mockRejectedValueOnce(error(503))
    api.login.mockReturnValueOnce(oldLogin.promise)
    await session.restore()
    const signingIn = session.authenticate('login', credentials)
    const signingOut = session.logout()
    oldLogin.reject(error(null))
    await expect(signingIn).resolves.toBeUndefined()
    await signingOut
    expect(session.getSnapshot().kind).toBe('logout-error')
    expect(api.logout).not.toHaveBeenCalled()
    await session.logout()
    expect(session.getSnapshot().kind).toBe('signed-out')
  })

  it('aborts private work and clears private cache immediately, preserving public data', async () => {
    const { api, query, session } = setup()
    await session.restore()
    const active = session.getSnapshot()
    if (active.kind !== 'authenticated') throw new Error('Missing authenticated state')
    const revocation = deferred<undefined>()
    api.logout.mockImplementationOnce(() => revocation.promise)
    const key = queryKeys.workspace(user.id, 'workspace')
    query.setQueryData(['public'], 'available')
    const readStarted = deferred<AbortSignal>()
    const privateQuery = query.fetchQuery({ queryKey: key, queryFn: ({ signal }) => {
      readStarted.resolve(signal)
      return new Promise<string>(() => undefined)
    } }).catch(() => undefined)
    const querySignal = await readStarted.promise
    query.getMutationCache().build(query, {})
    expect(session.getCsrfToken(active.signal)).toBe(csrf)
    const logout = session.logout()
    expect(active.signal.aborted).toBe(true)
    expect(querySignal.aborted).toBe(true)
    expect(query.getQueryState(key)).toBeUndefined()
    expect(query.getMutationCache().getAll()).toEqual([])
    expect(query.getQueryData(['public'])).toBe('available')
    expect(session.getCsrfToken(active.signal)).toBeUndefined()
    expect(session.getSnapshot().kind).toBe('signing-out')
    revocation.resolve(undefined)
    await logout
    await privateQuery
    expect(session.getSnapshot().kind).toBe('signed-out')
    query.clear()
  })

  it.each([null, 403, 503])('keeps private content locked after uncertain logout (%s)', async status => {
    const { api, session } = setup()
    await session.restore()
    api.logout.mockRejectedValueOnce(error(status))
    await session.logout()
    expect(session.getSnapshot()).toMatchObject({ kind: 'logout-error', error: { status } })
    await session.restore()
    expect(api.me).toHaveBeenCalledTimes(1)
    const recovery = deferred<typeof result>()
    api.me.mockReturnValueOnce(recovery.promise)
    const retry = session.logout()
    expect(session.getSnapshot().kind).toBe('signing-out')
    recovery.resolve({ ...result, data: { ...result.data, csrf_token: 'b'.repeat(64) } })
    await retry
    expect(api.logout).toHaveBeenLastCalledWith({ csrfToken: 'b'.repeat(64) })
    expect(session.getSnapshot().kind).toBe('signed-out')
  })

  it('treats 401 on logout as absence of a valid session', async () => {
    const { api, session } = setup()
    await session.restore()
    api.logout.mockRejectedValueOnce(error(401))
    await session.logout()
    expect(session.getSnapshot().kind).toBe('signed-out')
  })

  it('expires the current identity without expiring a later identity from an old signal', async () => {
    const { api, session } = setup()
    await session.restore()
    const first = session.getSnapshot()
    if (first.kind !== 'authenticated') throw new Error('Missing authenticated state')
    api.me.mockRejectedValueOnce(error(401))
    await session.refresh(first.signal)
    expect(first.signal.aborted).toBe(true)
    expect(session.getSnapshot().kind).toBe('signed-out')
    await session.authenticate('login', credentials)
    session.expire(first.signal)
    expect(session.getSnapshot().kind).toBe('authenticated')
  })

  it('cancels a focused-session recheck on logout and discards its late result', async () => {
    const { api, session } = setup()
    await session.restore()
    const active = session.getSnapshot()
    if (active.kind !== 'authenticated') throw new Error('Missing authenticated state')
    const late = deferred<typeof result>()
    api.me.mockReturnValueOnce(late.promise)
    const refresh = session.refresh(active.signal)
    await session.logout()
    expect(api.me.mock.lastCall?.[0]?.signal?.aborted).toBe(true)
    late.resolve(result)
    await refresh
    expect(session.getSnapshot().kind).toBe('signed-out')
  })

  it('clears the old identity and scoped cache when recheck finds a different account', async () => {
    const { api, query, session } = setup()
    await session.restore()
    const active = session.getSnapshot()
    if (active.kind !== 'authenticated') throw new Error('Missing authenticated state')
    query.setQueryData(queryKeys.workspace(user.id, 'workspace'), 'private record')
    const another = { ...user, id: requestId, email: 'another@example.com' }
    api.me.mockResolvedValueOnce({ ...result, data: { user: another, csrf_token: csrf } })
    await session.refresh(active.signal)
    expect(active.signal.aborted).toBe(true)
    expect(query.getQueryData(queryKeys.workspace(user.id, 'workspace'))).toBeUndefined()
    expect(session.getSnapshot()).toMatchObject({ kind: 'authenticated', user: another })
    query.clear()
  })
})
