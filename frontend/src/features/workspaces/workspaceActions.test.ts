import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { createAuthSession } from '../../app/authSession'
import { createQueryClient, queryKeys } from '../../app/query'
import { performWorkspaceWrite, workspaceFailure } from './workspaceActions'
import type { Workspace } from './workspaceData'
import { protectedWorkspaceRead } from './workspaceQueries'

const user = { id: '01900100-0190-4130-8000-000000000001', email: 'fixture@example.net', created_at: '2026-01-01T00:00:00Z' }
const row: Workspace = { id: '01900100-0190-4130-8000-000000000002', name: 'Renamed workspace', role: 'admin', created_at: user.created_at }

function pendingWrite() {
  const controller = new AbortController()
  let resolve!: (workspace: Workspace) => void
  let reject!: (reason: ApiError) => void
  const deferred = new Promise<Workspace>((success, failure) => { resolve = success; reject = failure })
  const options = {
    id: row.id, name: row.name, csrf: 'a'.repeat(64), signal: controller.signal, write: vi.fn(() => deferred),
    isCurrent: vi.fn(() => true), onSuccess: vi.fn(), onFailure: vi.fn(), refreshOriginal: vi.fn(), expire: vi.fn(),
  }
  return { options, controller, resolve, reject }
}

describe('workspace mutation scope', () => {
  it('prevents a second submit even if the same workspace is revisited before the write settles', async () => {
    const { options, resolve } = pendingWrite()
    const original = performWorkspaceWrite(options)
    await performWorkspaceWrite(options)
    expect(options.write).toHaveBeenCalledTimes(1)
    expect(options.onFailure).toHaveBeenCalledWith(expect.objectContaining({ status: 409 }))
    resolve(row)
    await original
    expect(options.onSuccess).toHaveBeenCalledWith(row)
    expect(options.refreshOriginal).toHaveBeenCalledOnce()
  })

  it('keeps a delayed original write out of another workspace view but refreshes its scope', async () => {
    const { options, resolve } = pendingWrite()
    const original = performWorkspaceWrite(options)
    options.isCurrent.mockReturnValue(false)
    resolve(row)
    await original
    expect(options.onSuccess).not.toHaveBeenCalled()
    expect(options.onFailure).not.toHaveBeenCalled()
    expect(options.refreshOriginal).toHaveBeenCalledOnce()
    expect(options.write).toHaveBeenCalledWith(row.id, row.name, options.csrf, options.signal)
  })

  it('drops all callbacks from the old authentication generation after logout or replacement', async () => {
    const { options, reject, controller } = pendingWrite()
    const original = performWorkspaceWrite(options)
    controller.abort()
    reject(new ApiError('Expired', 401))
    await original
    expect(options.onFailure).not.toHaveBeenCalled()
    expect(options.onSuccess).not.toHaveBeenCalled()
    expect(options.expire).not.toHaveBeenCalled()
    expect(options.refreshOriginal).not.toHaveBeenCalled()
  })

  it.each([403, 404, 422, 429, 503, null])('reports failures safely and gives the original scope a chance to refresh (%s)', async status => {
    const { options, reject } = pendingWrite()
    const original = performWorkspaceWrite(options)
    const error = new ApiError('Untrusted response', status, undefined, 12)
    reject(error)
    await original
    expect(options.onFailure).toHaveBeenCalledWith(error)
    expect(options.refreshOriginal).toHaveBeenCalledWith(error)
    expect(workspaceFailure(error, true)).not.toContain('Untrusted response')
    if (status === 429) expect(workspaceFailure(error, true)).toContain('12 seconds')
  })

  it('expires only the current authentication generation on a 401', async () => {
    const { options, reject } = pendingWrite()
    const original = performWorkspaceWrite(options)
    reject(new ApiError('Expired', 401))
    await original
    expect(options.expire).toHaveBeenCalledOnce()
    expect(options.onFailure).not.toHaveBeenCalled()
  })
})

describe('protected workspace reads', () => {
  async function authenticate() {
    const queryClient = createQueryClient()
    const session = createAuthSession({ register: vi.fn(), login: vi.fn(), logout: vi.fn().mockResolvedValue(undefined),
      me: vi.fn().mockResolvedValue({ data: { user, csrf_token: 'a'.repeat(64) }, request_id: user.id }) }, queryClient)
    await session.restore()
    const state = session.getSnapshot()
    if (state.kind !== 'authenticated') throw new Error('Fixture session was not established')
    return { session, state, queryClient }
  }

  it('discards reads canceled during a workspace change without expiring the session', async () => {
    const auth = await authenticate()
    const query = new AbortController()
    await expect(protectedWorkspaceRead(auth, query.signal, async (signal) => {
      query.abort()
      expect(signal.aborted).toBe(true)
      throw new ApiError('Old response', 401)
    })).rejects.toMatchObject({ name: 'AbortError' })
    expect(auth.session.getSnapshot().kind).toBe('authenticated')
    auth.queryClient.clear()
  })

  it('expires the current auth and clears all of its workspace data on 401', async () => {
    const auth = await authenticate()
    const own = queryKeys.workspace(user.id, row.id)
    const unrelated = queryKeys.workspace('unrelated', row.id)
    auth.queryClient.setQueryData(own, row)
    auth.queryClient.setQueryData(unrelated, row)
    await expect(protectedWorkspaceRead(auth, new AbortController().signal, async () => {
      throw new ApiError('Expired', 401)
    })).rejects.toMatchObject({ status: 401 })
    expect(auth.state.signal.aborted).toBe(true)
    expect(auth.queryClient.getQueryData(own)).toBeUndefined()
    expect(auth.queryClient.getQueryData(unrelated)).toEqual(row)
    auth.queryClient.clear()
  })

  it('discards a late response and clears private data after logout', async () => {
    const auth = await authenticate()
    auth.queryClient.setQueryData(queryKeys.workspaceList(user.id, 0, 25), [row])
    await expect(protectedWorkspaceRead(auth, new AbortController().signal, async () => {
      await auth.session.logout()
      return row
    })).rejects.toMatchObject({ name: 'AbortError' })
    expect(auth.queryClient.getQueryData(queryKeys.workspaceList(user.id, 0, 25))).toBeUndefined()
    auth.queryClient.clear()
  })
})
