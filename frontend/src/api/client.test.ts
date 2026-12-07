import { describe, expect, expectTypeOf, it, vi } from 'vitest'
import { ApiError, createApiClient } from './client'
import type { operations } from './schema'

const workspace = '02d63fcb-1936-456d-ade3-9b0c683e6397'
const target = '14d2fe61-9ad4-4113-9d44-7f588963fa60'
const requestId = '4c22bf99-45d2-4f3f-b6e8-827bb13de04a'
const write = { csrfToken: 'a'.repeat(64) }
const credentials = { email: 'demo@example.com', password: 'example-password' }
const name = { name: 'Demo workspace' }
const role = { role: 'manager' } as const
const enrollment = { email: credentials.email, role: 'member' } as const
const base = `/workspaces/${workspace}`

describe('typed API client', () => {
  it('infers success payloads and bodyless deletes from OpenAPI', () => {
    const client = createApiClient()
    expectTypeOf(client.me).returns.toEqualTypeOf<
      Promise<operations['authMe']['responses'][200]['content']['application/json']>
    >()
    expectTypeOf(client.addMember).parameter(1).toEqualTypeOf<
      operations['workspaceMemberAdd']['requestBody']['content']['application/json']
    >()
    expectTypeOf(client.deleteKnowledgeBase).returns.toEqualTypeOf<Promise<undefined>>()
  })

  it('sends the E01–E15 methods and bodies through the same-origin proxy', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = createApiClient(fetcher)
    const cases: [() => Promise<unknown>, string, string, number, unknown?, boolean?][] = [
      [() => client.register(credentials), 'POST', '/auth/register', 201, credentials],
      [() => client.login(credentials), 'POST', '/auth/login', 200, credentials],
      [() => client.me(), 'GET', '/auth/me', 200],
      [() => client.logout(write), 'POST', '/auth/logout', 204, undefined, true],
      [() => client.listWorkspaces({ offset: 25, limit: 10 }), 'GET', '/workspaces?offset=25&limit=10', 200],
      [() => client.createWorkspace(name, write), 'POST', '/workspaces', 201, name, true],
      [() => client.renameWorkspace(workspace, name, write), 'PATCH', base, 200, name, true],
      [() => client.listMembers(workspace), 'GET', `${base}/members`, 200],
      [() => client.addMember(workspace, enrollment, write), 'POST', `${base}/members`, 201, enrollment, true],
      [() => client.updateMemberRole(workspace, target, role, write), 'PATCH', `${base}/members/${target}`, 200, role, true],
      [() => client.removeMember(workspace, target, write), 'DELETE', `${base}/members/${target}`, 204, undefined, true],
      [() => client.listKnowledgeBases(workspace, { offset: 0 }), 'GET', `${base}/kbs?offset=0`, 200],
      [() => client.createKnowledgeBase(workspace, name, write), 'POST', `${base}/kbs`, 201, name, true],
      [() => client.renameKnowledgeBase(workspace, target, name, write), 'PATCH', `${base}/kbs/${target}`, 200, name, true],
      [() => client.deleteKnowledgeBase(workspace, target, write), 'DELETE', `${base}/kbs/${target}`, 204, undefined, true],
    ]
    const payload = { data: { id: target }, request_id: requestId }
    for (const [call, method, path, status, body, needsCsrf] of cases) {
      const response = status === 204 ? new Response(null, { status }) : Response.json(payload, { status })
      const json = vi.spyOn(response, 'json')
      fetcher.mockResolvedValueOnce(response)
      expect(await call()).toEqual(status === 204 ? undefined : payload)
      if (status === 204) expect(json).not.toHaveBeenCalled()
      const [url, options] = fetcher.mock.lastCall!
      expect(url).toBe(`/api/v1${path}`)
      expect(options).toMatchObject({ method, credentials: 'same-origin', redirect: 'error', cache: 'no-store' })
      expect(options?.body).toBe(body === undefined ? undefined : JSON.stringify(body))
      const headers = new Headers(options?.headers)
      expect(headers.get('accept')).toBe('application/json')
      expect(headers.get('content-type')).toBe(body === undefined ? null : 'application/json')
      expect(headers.get('x-csrf-token')).toBe(needsCsrf ? write.csrfToken : null)
      for (const header of ['origin', 'cookie', 'authorization']) expect(headers.has(header)).toBe(false)
    }
  })

  it('rejects malformed CSRF and invalid resource identifiers before fetching', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = createApiClient(fetcher)
    await expect(client.logout({ csrfToken: 'invalid' })).rejects.toBeInstanceOf(ApiError)
    expect(() => client.listMembers('../auth')).toThrow('invalid')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it.each([401, 403, 404, 409, 422, 429, 503, 500])('normalizes status %i without retaining sensitive server text', async (status) => {
    const serverText = 'private credential or debug text'
    const headers = { 'retry-after': '17' }
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({ error: { message: serverText }, request_id: requestId }, { status, headers }),
    )
    const error: unknown = await createApiClient(fetcher).me().catch((error: unknown) => error)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status, requestId, retryAfter: status === 429 ? 17 : undefined })
    expect(JSON.stringify(error)).not.toContain(serverText)
    expect(String(error)).not.toContain(serverText)
  })

  it('handles untrusted IDs, malformed responses, and transport failures safely', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = createApiClient(fetcher)
    fetcher.mockResolvedValueOnce(new Response('proxy output', { status: 503, headers: { 'x-request-id': 'invalid' } }))
    await expect(client.me()).rejects.toMatchObject({ status: 503, requestId: undefined })
    fetcher.mockResolvedValueOnce(new Response('{bad}', { headers: { 'Content-Type': 'application/json' } }))
    await expect(client.me()).rejects.toMatchObject({ status: 200, message: 'The API returned an invalid response.' })
    fetcher.mockResolvedValueOnce(Response.json({ data: 'invalid', request_id: requestId }))
    await expect(client.me()).rejects.toMatchObject({ status: 200, message: 'The API returned an invalid response.' })
    fetcher.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await expect(client.me()).rejects.toMatchObject({ status: 204, message: 'The API returned an unexpected status.' })
    fetcher.mockRejectedValueOnce(new Error('underlying private network detail'))
    await expect(client.me()).rejects.toMatchObject({ status: null, message: 'Unable to reach the API.' })
  })

  it('propagates cancellation and discards a late, otherwise successful response', async () => {
    const controller = new AbortController()
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_url, options) => {
      controller.abort()
      expect(options?.signal?.aborted).toBe(true)
      return Response.json({ data: {}, request_id: requestId })
    })
    const client = createApiClient(fetcher)
    await expect(client.me({ signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' })
    await expect(client.me({ signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})
