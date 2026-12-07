import type { QueryClient } from '@tanstack/react-query'
import { ApiError, createApiClient } from '../api/client'
import type { components } from '../api/schema'
import { queryKeys } from './query'

type User = components['schemas']['UserPublic']
type Credentials = components['schemas']['Credentials']
type AuthResult = components['schemas']['AuthResult']
type AuthApi = Pick<ReturnType<typeof createApiClient>, 'register' | 'login' | 'me' | 'logout'>

export type AuthState =
  | { kind: 'restoring' | 'signed-out' | 'registering' | 'signing-in' | 'signing-out' }
  | { kind: 'authenticated'; user: User; signal: AbortSignal }
  | { kind: 'restore-error' | 'logout-error'; error: ApiError }

function safeError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError('Authentication is temporarily unavailable.', null)
}

function isSignedOut(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401
}

function checkedUser(user: User): User {
  if (!user || typeof user.id !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(user.id)
    || typeof user.email !== 'string' || !user.email || [...user.email].length > 320
    || typeof user.created_at !== 'string' || !Number.isFinite(Date.parse(user.created_at))) {
    throw new ApiError('The API returned an invalid account response.', null)
  }
  return { id: user.id, email: user.email, created_at: user.created_at }
}

function checkedSession(result: AuthResult): AuthResult {
  if (!result || typeof result.csrf_token !== 'string' || !/^[\da-f]{64}$/.test(result.csrf_token)) {
    throw new ApiError('The API returned an invalid session response.', null)
  }
  return { user: checkedUser(result.user), csrf_token: result.csrf_token }
}

export function createAuthSession(api: AuthApi, queryClient: QueryClient) {
  let state: AuthState = { kind: 'restoring' }
  let generation = 0
  let restoreRequest: AbortController | undefined
  let privateRequests: AbortController | undefined
  let csrfToken: string | undefined
  // These operations can change the browser cookie even when their UI result is stale.
  let cookieWrite: Promise<unknown> | undefined
  const listeners = new Set<() => void>()

  function publish(next: AuthState) {
    state = next
    listeners.forEach(listener => listener())
  }

  function clearPrivateState() {
    privateRequests?.abort()
    privateRequests = undefined
    csrfToken = undefined
    const privateQueries = { queryKey: state.kind === 'authenticated' ? queryKeys.user(state.user.id) : ['user'] }
    void queryClient.cancelQueries(privateQueries)
    queryClient.removeQueries(privateQueries)
    // The app's mutation cache is reserved for private resource writes.
    queryClient.getMutationCache().clear()
  }

  function advance() {
    generation += 1
    restoreRequest?.abort()
    restoreRequest = undefined
    return generation
  }

  function acceptSession(session: AuthResult) {
    clearPrivateState()
    csrfToken = session.csrf_token
    privateRequests = new AbortController()
    publish({ kind: 'authenticated', user: session.user, signal: privateRequests.signal })
  }

  async function restore() {
    if ((state.kind !== 'restoring' && state.kind !== 'restore-error') || cookieWrite) return
    const started = advance()
    const request = new AbortController()
    restoreRequest = request
    publish({ kind: 'restoring' })
    try {
      const response = await api.me({ signal: request.signal })
      if (started === generation) acceptSession(checkedSession(response.data))
    } catch (error) {
      if (started !== generation) return
      clearPrivateState()
      publish(isSignedOut(error) ? { kind: 'signed-out' } : { kind: 'restore-error', error: safeError(error) })
    } finally {
      if (started === generation) restoreRequest = undefined
    }
  }

  async function refresh(signal: AbortSignal) {
    if (state.kind !== 'authenticated' || state.signal !== signal || restoreRequest || cookieWrite) return
    const userId = state.user.id
    const started = generation
    const request = new AbortController()
    restoreRequest = request
    try {
      const me = checkedSession((await api.me({ signal: request.signal })).data)
      if (started !== generation) return
      if (me.user.id !== userId) {
        advance()
        acceptSession(me)
      } else {
        csrfToken = me.csrf_token
      }
    } catch (error) {
      if (started !== generation) return
      if (isSignedOut(error)) expire(signal)
      else {
        advance()
        clearPrivateState()
        publish({ kind: 'restore-error', error: safeError(error) })
      }
    } finally {
      if (restoreRequest === request) restoreRequest = undefined
    }
  }

  async function authenticate(mode: 'register' | 'login', credentials: Credentials): Promise<User | undefined> {
    if (state.kind !== 'signed-out' || cookieWrite) return
    const started = advance()
    publish({ kind: mode === 'register' ? 'registering' : 'signing-in' })
    if (mode === 'register') {
      try {
        const response = await api.register(credentials)
        if (started === generation) return checkedUser(response.data)
      } catch (error) {
        if (started === generation) throw safeError(error)
      } finally {
        if (started === generation) publish({ kind: 'signed-out' })
      }
      return
    }

    const pending = Promise.resolve().then(() => api.login(credentials))
    cookieWrite = pending
    try {
      const response = await pending
      if (started !== generation) return
      const session = checkedSession(response.data)
      acceptSession(session)
      return session.user
    } catch (error) {
      if (started !== generation) return
      const failure = safeError(error)
      // A bad or incomplete success response leaves the cookie's outcome uncertain.
      if (failure.status === null || (failure.status >= 200 && failure.status < 300)) {
        publish({ kind: 'restore-error', error: failure })
      } else {
        publish({ kind: 'signed-out' })
      }
      throw failure
    } finally {
      if (cookieWrite === pending) cookieWrite = undefined
    }
  }

  async function logout() {
    if (state.kind !== 'authenticated' && state.kind !== 'signing-in' && state.kind !== 'logout-error') return
    const previousWrite = cookieWrite
    const token = csrfToken
    const started = advance()
    clearPrivateState()
    publish({ kind: 'signing-out' })
    const pending = (async () => {
      if (previousWrite) {
        // Wait for the browser's login request before probing the current cookie.
        await previousWrite.catch(() => undefined)
      }
      const csrf = token ?? checkedSession((await api.me()).data).csrf_token
      await api.logout({ csrfToken: csrf })
    })()
    cookieWrite = pending
    try {
      await pending
      if (started === generation) publish({ kind: 'signed-out' })
    } catch (error) {
      if (started !== generation) return
      publish(isSignedOut(error) ? { kind: 'signed-out' } : { kind: 'logout-error', error: safeError(error) })
    } finally {
      if (cookieWrite === pending) cookieWrite = undefined
    }
  }

  function expire(signal: AbortSignal) {
    if (state.kind !== 'authenticated' || state.signal !== signal) return
    advance()
    clearPrivateState()
    publish({ kind: 'signed-out' })
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    restore,
    refresh,
    cancelRestore() {
      if (restoreRequest) advance()
    },
    authenticate,
    logout,
    expire,
    getCsrfToken: (signal: AbortSignal) =>
      state.kind === 'authenticated' && state.signal === signal ? csrfToken : undefined,
  }
}

export type AuthSession = ReturnType<typeof createAuthSession>
