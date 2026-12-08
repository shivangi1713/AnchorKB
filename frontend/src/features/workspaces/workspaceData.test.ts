import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { safeReturnPath } from '../../app/authForm'
import { lastWorkspaceOffset, readWorkspacePage, resolveWorkspace, saveWorkspace, workspaceListPath, workspaceName, workspaceOffset } from './workspaceData'
import type { Workspace, WorkspacePage } from './workspaceData'

const id = '01900100-0190-4130-8000-000000000001'
const other = '01900100-0190-4130-8000-000000000002'
const row = (workspaceId = id, name = 'Workspace North'): Workspace => ({ id: workspaceId, name, role: 'admin', created_at: '2026-01-01T00:00:00Z' })
const page = (data: Workspace[], offset: number, limit: number, total: number): WorkspacePage => ({
  data, page: { offset, limit, total }, request_id: '71000000-0000-4000-8000-000000000001',
})
const signal = () => new AbortController().signal
const json = (data: unknown, status = 200) => Response.json(data, { status })

afterEach(() => vi.unstubAllGlobals())

describe('workspace names, URL state and return targets', () => {
  it.each([['  Test workspace ', 'Test workspace'], ['a', undefined], ['a\0b', undefined], ['🧪'.repeat(100), '🧪'.repeat(100)], ['🧪'.repeat(101), undefined]])(
    'applies the backend name boundary', (input, expected) => expect(workspaceName(input)).toBe(expected),
  )

  it.each([['offset=25', 25], ['offset=26', 0], ['offset=-25', 0], ['offset=25&offset=50', 0], ['offset=1e2', 0], ['offset=9999999999999999999', 0]])(
    'validates pagination %s', (input, expected) => expect(workspaceOffset(new URLSearchParams(input))).toBe(expected),
  )

  it('calculates the last valid offset and canonical links for an empty or shrinking collection', () => {
    expect([0, 1, 25, 26, 50, 51].map(lastWorkspaceOffset)).toEqual([0, 0, 0, 25, 25, 50])
    expect(workspaceListPath(0)).toBe('/workspaces')
    expect(workspaceListPath(25)).toBe('/workspaces?offset=25')
  })

  it('matches the server when trimming Unicode whitespace', () => {
    expect(workspaceName('\u0085x\u0085')).toBeUndefined()
    expect(workspaceName('\uFEFFx\uFEFF')).toBe('\uFEFFx\uFEFF')
  })

  it.each(['/workspaces', '/workspaces?offset=25', `/w/${id}`, `/w/${id}/settings`])('preserves recognized routes %s', target => {
    expect(safeReturnPath(target)).toBe(target)
  })

  it.each([`//example.test/w/${id}`, `/w/${id}/members`, `/w/${id}%2fsettings`, `/w/${id}#settings`, '/workspaces?offset=25&to=https://other.test'])('rejects unsupported routes %s', target => {
    expect(safeReturnPath(target)).toBeUndefined()
  })
})

describe('E05–E07 workspace data', () => {
  it('preserves E05 ordering and scoped totals, including an empty out-of-range page', async () => {
    const first = page([row(other), row(id)], 0, 25, 2)
    const empty = page([], 25, 25, 2)
    const fetch = vi.fn().mockResolvedValueOnce(json(first)).mockResolvedValueOnce(json(empty))
    vi.stubGlobal('fetch', fetch)
    expect(await readWorkspacePage(0, 25, signal())).toEqual(first)
    expect(await readWorkspacePage(25, 25, signal())).toEqual(empty)
    expect(fetch.mock.calls.map(([path]) => path)).toEqual([
      '/api/v1/workspaces?offset=0&limit=25', '/api/v1/workspaces?offset=25&limit=25',
    ])
  })

  it('rejects malformed pagination and unsupported roles as recovery errors', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(json(page([row()], 0, 25, 5)))
      .mockResolvedValueOnce(json(page([{ ...row(), role: 'owner' as Workspace['role'] }], 0, 25, 1))))
    for (let i = 0; i < 2; i += 1) await expect(readWorkspacePage(0, 25, signal())).rejects.toBeInstanceOf(ApiError)
  })

  it('advances to later E05 pages and stops when the current collection is exhausted', async () => {
    const read = vi.fn(async (offset, limit) => page(offset === 0 ? Array.from({ length: 100 }, () => row(other)) : [row()], offset, limit, 101))
    expect(await resolveWorkspace(id, signal(), read)).toEqual(row())
    expect(read.mock.calls.map(([offset]) => offset)).toEqual([0, 100])
    expect(await resolveWorkspace('01900100-0190-4130-8000-000000000003', signal(), read)).toBeNull()
    expect(await resolveWorkspace('bad-id', signal(), read)).toBeNull()
    expect(read).toHaveBeenCalledTimes(4)
  })

  it('handles a later page emptied by a membership change', async () => {
    const read = vi.fn(async (offset, limit) => page(offset === 0 ? Array.from({ length: 100 }, () => row(other)) : [], offset, limit, offset === 0 ? 101 : 99))
    expect(await resolveWorkspace(id, signal(), read)).toBeNull()
    expect(read.mock.calls.map(([offset]) => offset)).toEqual([0, 100])
  })

  it('discards a delayed scope result after cancellation and propagates a failed scan', async () => {
    const controller = new AbortController()
    const read = vi.fn(async () => {
      controller.abort()
      return page([row()], 0, 100, 1)
    })
    await expect(resolveWorkspace(id, controller.signal, read)).rejects.toMatchObject({ name: 'AbortError' })
    await expect(resolveWorkspace(id, signal(), vi.fn().mockRejectedValue(new ApiError('Unavailable', 503))))
      .rejects.toMatchObject({ status: 503 })
  })

  it('uses E06 and E07 with CSRF and accepts only the expected server identity and role', async () => {
    const payload = { data: row(), request_id: page([], 0, 25, 0).request_id }
    const fetch = vi.fn().mockResolvedValueOnce(json(payload, 201)).mockResolvedValueOnce(json(payload)).mockResolvedValueOnce(json(payload))
    vi.stubGlobal('fetch', fetch)
    const csrf = 'a'.repeat(64)
    expect(await saveWorkspace(null, row().name, csrf, signal())).toEqual(row())
    expect(await saveWorkspace(id, row().name, csrf, signal())).toEqual(row())
    await expect(saveWorkspace(other, row().name, csrf, signal())).rejects.toBeInstanceOf(ApiError)
    expect(fetch.mock.calls[0][0]).toBe('/api/v1/workspaces')
    expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'POST', credentials: 'same-origin' })
    expect(fetch.mock.calls[1][0]).toBe(`/api/v1/workspaces/${id}`)
    expect(fetch.mock.calls[1][1]).toMatchObject({ method: 'PATCH' })
    expect(fetch.mock.calls[1][1].headers.get('X-CSRF-Token')).toBe(csrf)
  })
})
