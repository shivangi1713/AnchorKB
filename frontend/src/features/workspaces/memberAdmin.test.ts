import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { safeReturnPath, validAccountEmail } from '../../app/authForm'
import { createQueryClient, queryKeys } from '../../app/query'
import { memberOffset, memberSettingsPath } from '../../app/routes'
import { changeMember, clearMemberPages, memberFailure, memberRole, readMembers, selfAccessChange, startMemberWrite } from './memberAdmin'
import type { Member, MemberChange } from './memberAdmin'

const id = '01900100-0190-4130-8000-000000000001'
const other = '01900100-0190-4130-8000-000000000002'
const user: Member = { user_id: id, email: 'admin@example.net', role: 'admin', created_at: '2026-01-01T00:00:00Z' }
const peer: Member = { ...user, user_id: other, email: 'peer@example.net', role: 'manager' }
const csrf = 'b'.repeat(64)
const add = { kind: 'add', email: 'Peer@EXAMPLE.net', role: 'manager' } as const
const remove = { kind: 'remove', member: user } as const
const demote = { kind: 'role', member: user, role: 'member' } as const

afterEach(() => vi.unstubAllGlobals())

describe('membership routes and contracts', () => {
  it.each(['admin', 'manager', 'member'])('supports the %s role', role => expect(memberRole(role)).toBe(true))
  it.each(['owner', '__proto__', ''])('rejects unsupported roles (%s)', role => expect(memberRole(role)).toBe(false))
  it('validates account email without canonicalizing the address in the browser', () => {
    expect(validAccountEmail(' Peer@EXAMPLE.net ')).toBe(true)
    expect(validAccountEmail('invalid')).toBe(false)
    expect(validAccountEmail('x'.repeat(320) + '@example.net')).toBe(false)
  })
  it.each([['membersOffset=25', 25], ['membersOffset=01', 0], ['membersOffset=-25', 0],
    ['membersOffset=25&membersOffset=50', 0], ['membersOffset=99999999999999999999', 0]])(
    'validates pagination %s', (query, offset) => expect(memberOffset(new URLSearchParams(query))).toBe(offset),
  )
  it('preserves only an allowlisted settings return path with pagination', () => {
    expect(safeReturnPath(memberSettingsPath(id, 25))).toBe(memberSettingsPath(id, 25))
    expect(safeReturnPath('/w/' + id + '?membersOffset=25')).toBeUndefined()
    expect(safeReturnPath(memberSettingsPath(id, 25) + '&next=//external.test')).toBeUndefined()
  })
  it('keeps the server ordering and total and passes the query signal to E08', async () => {
    const page = { data: [peer, user], page: { offset: 25, limit: 25, total: 27 }, request_id: id }
    const fetch = vi.fn().mockResolvedValue(Response.json(page))
    vi.stubGlobal('fetch', fetch)
    expect(await readMembers(id, 25, new AbortController().signal)).toEqual(page)
    expect(fetch).toHaveBeenCalledWith('/api/v1/workspaces/' + id + '/members?offset=25&limit=25',
      expect.objectContaining({ method: 'GET', signal: expect.any(AbortSignal) }))
    const request = fetch.mock.calls[0][1]
    expect(request.headers.has('X-CSRF-Token')).toBe(false)
  })
  it('accepts an emptied stale page and rejects mismatched page metadata', async () => {
    const payload = { data: [], page: { offset: 25, limit: 25, total: 25 }, request_id: id }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(payload)).mockResolvedValueOnce(Response.json(payload)))
    const signal = new AbortController().signal
    expect(await readMembers(id, 25, signal)).toEqual(payload)
    await expect(readMembers(id, 0, signal)).rejects.toBeInstanceOf(ApiError)
  })
  it('uses the typed mutations with a CSRF header and handles the empty 204', async () => {
    const wrap = (row: Member, status: number) => Response.json({ data: row, request_id: id }, { status })
    const fetch = vi.fn().mockResolvedValueOnce(wrap(peer, 201))
      .mockResolvedValueOnce(wrap({ ...user, role: 'member' }, 200)).mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)
    const signal = new AbortController().signal
    expect(await changeMember(other, add, csrf, signal)).toEqual(peer)
    expect(await changeMember(other, demote, csrf, signal)).toMatchObject({ role: 'member', user_id: id })
    await expect(changeMember(other, remove, csrf, signal)).resolves.toBeUndefined()
    expect(fetch.mock.calls.map(([url, init]) => [url, init.method, init.headers.get('X-CSRF-Token')])).toEqual([
      ['/api/v1/workspaces/' + other + '/members', 'POST', csrf],
      ['/api/v1/workspaces/' + other + '/members/' + id, 'PATCH', csrf],
      ['/api/v1/workspaces/' + other + '/members/' + id, 'DELETE', csrf],
    ])
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ email: add.email, role: add.role })
  })
  it('rejects a response for a different target or role', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ data: peer, request_id: id })))
    await expect(changeMember(other, demote, csrf, new AbortController().signal)).rejects.toBeInstanceOf(ApiError)
  })
})

describe('membership permission transitions and recovery', () => {
  it.each([['add', add, undefined], ['demotion', demote, 'demoted'], ['removal', remove, 'removed'],
    ['another account', { kind: 'remove', member: peer }, undefined], ['unchanged admin', { ...demote, role: 'admin' }, undefined]] as const)(
    'classifies actor access after %s', (_, change: MemberChange, expected) => expect(selfAccessChange(change, id)).toBe(expected),
  )
  it('locks duplicate writes across view transitions and allows other sessions and workspaces', () => {
    const controller = new AbortController()
    const finish = startMemberWrite(controller.signal, id)
    expect(finish).toBeTypeOf('function')
    expect(startMemberWrite(controller.signal, id)).toBeUndefined()
    expect(startMemberWrite(controller.signal, other)).toBeTypeOf('function')
    expect(startMemberWrite(new AbortController().signal, id)).toBeTypeOf('function')
    finish?.()
    expect(startMemberWrite(controller.signal, id)).toBeTypeOf('function')
    controller.abort()
    expect(startMemberWrite(controller.signal, 'third')).toBeUndefined()
  })
  it('aborts pending reads and clears only the original member pages', async () => {
    const client = createQueryClient()
    const first = queryKeys.workspacePage(id, id, 'members', 0, 25)
    const later = queryKeys.workspacePage(id, id, 'members', 25, 25)
    const preserved = [queryKeys.workspacePage(id, other, 'members', 0, 25),
      queryKeys.workspacePage(other, id, 'members', 0, 25), queryKeys.workspace(id, id)]
    for (const key of [first, ...preserved]) client.setQueryData(key, [user])
    let received: AbortSignal | undefined
    let resolve: (value: Member[]) => void = () => undefined
    const pending = client.fetchQuery({ queryKey: later, queryFn: ({ signal }) => {
      received = signal
      return new Promise<Member[]>(done => { resolve = done })
    } }).catch(error => error)
    clearMemberPages(client, id, id)
    resolve([peer])
    await pending
    expect(received?.aborted).toBe(true)
    expect(client.getQueryData(first)).toBeUndefined()
    expect(client.getQueryData(later)).toBeUndefined()
    for (const key of preserved) expect(client.getQueryData(key)).toEqual([user])
    client.clear()
  })
  it('uses operation-specific safe conflict and missing-account messages', () => {
    expect(memberFailure(new ApiError('Private text', 409), add)).toMatch(/already a member/)
    expect(memberFailure(new ApiError('Private text', 409), demote)).toMatch(/at least one administrator/)
    expect(memberFailure(new ApiError('Private text', 409), remove)).toMatch(/at least one administrator/)
    expect(memberFailure(new ApiError('Private text', 404), add)).toMatch(/No registered account/)
    expect(memberFailure(new ApiError('Private text', 404), remove)).toMatch(/membership is unavailable/)
    expect(memberFailure(new ApiError('Private text', 429, undefined, 5))).toContain('5 seconds')
  })
})
