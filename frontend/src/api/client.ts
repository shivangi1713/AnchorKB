import type { operations } from './schema'

type RequestBody<Name extends keyof operations> =
  operations[Name] extends { requestBody: { content: { 'application/json': infer Payload } } }
    ? Payload
    : never

type Result<Name extends keyof operations, Status extends keyof operations[Name]['responses']> =
  operations[Name]['responses'][Status] extends { content: { 'application/json': infer Payload } }
    ? Payload
    : undefined

type ReadOptions = { signal?: AbortSignal }
type WriteOptions = ReadOptions & { csrfToken: string }
type Page = { offset?: number; limit?: number }
type RequestOptions = ReadOptions & { body?: unknown; csrfToken?: string }

const messages: Partial<Record<number, string>> = {
  401: 'Authentication is required.',
  403: 'This action is forbidden.',
  404: 'The requested resource was not found.',
  409: 'The request conflicts with the current resource state.',
  422: 'The request contains invalid values.',
  429: 'Too many requests. Try again later.',
  503: 'The service is unavailable. Try again later.',
}
const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i
const csrf = /^[\da-f]{64}$/

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly requestId?: string,
    readonly retryAfter?: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function responseError(response: Response, signal: AbortSignal): Promise<ApiError> {
  let body: unknown
  try {
    if (isJson(response)) body = await response.json()
  } catch {
    if (signal.aborted) throw signal.reason
  }
  signal.throwIfAborted()
  const candidate = isRecord(body) ? body.request_id : undefined
  const requestId = response.headers.get('x-request-id') ?? candidate
  const retry = response.headers.get('retry-after')
  const seconds = retry && /^\d+$/.test(retry) ? Number(retry) : undefined
  return new ApiError(
    messages[response.status] ?? 'The request could not be completed.',
    response.status,
    typeof requestId === 'string' && uuid.test(requestId) ? requestId : undefined,
    response.status === 429 && Number.isSafeInteger(seconds) ? seconds : undefined,
  )
}

function isJson(response: Response): boolean {
  return response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() === 'application/json'
}

function routeId(id: string): string {
  if (!uuid.test(id)) throw new ApiError('The resource identifier is invalid.', null)
  return id
}

function withPage(path: string, page: Page): string {
  const query = new URLSearchParams()
  if (page.offset !== undefined) query.set('offset', String(page.offset))
  if (page.limit !== undefined) query.set('limit', String(page.limit))
  return query.size ? `${path}?${query}` : path
}

const workspace = (id: string) => `/workspaces/${routeId(id)}`
const member = (workspaceId: string, userId: string) => `${workspace(workspaceId)}/members/${routeId(userId)}`
const kb = (workspaceId: string, kbId: string) => `${workspace(workspaceId)}/kbs/${routeId(kbId)}`

export function createApiClient(fetcher: typeof fetch = globalThis.fetch) {
  async function request<Name extends keyof operations, Status extends 200 | 201 | 204>(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    expected: Status & keyof operations[Name]['responses'],
    options: RequestOptions = {},
  ): Promise<Result<Name, Status & keyof operations[Name]['responses']>> {
    const deadline = AbortSignal.timeout(8_000)
    const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline
    // Forward only the fields the operation is allowed to send.
    const headers = new Headers({ Accept: 'application/json' })
    if (options.body !== undefined) headers.set('Content-Type', 'application/json')
    if ('csrfToken' in options) {
      if (typeof options.csrfToken !== 'string' || !csrf.test(options.csrfToken)) {
        throw new ApiError('A valid CSRF token is required.', null)
      }
      headers.set('X-CSRF-Token', options.csrfToken)
    }
    signal.throwIfAborted()
    let response: Response
    try {
      response = await fetcher(`/api/v1${path}`, {
        method, signal, headers, cache: 'no-store', credentials: 'same-origin', redirect: 'error',
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      })
    } catch {
      if (options.signal?.aborted) throw options.signal.reason
      throw new ApiError(deadline.aborted ? 'The request timed out.' : 'Unable to reach the API.', null)
    }
    try {
      signal.throwIfAborted()
      if (!response.ok) throw await responseError(response, signal)
      if (response.status !== expected) throw new ApiError('The API returned an unexpected status.', response.status)
      if (response.status === 204) return undefined as Result<Name, Status & keyof operations[Name]['responses']>
      const payload: unknown = isJson(response) ? await response.json() : undefined
      signal.throwIfAborted()
      if (!isRecord(payload) || (!isRecord(payload.data) && !Array.isArray(payload.data))
        || typeof payload.request_id !== 'string' || !uuid.test(payload.request_id)) {
        throw new ApiError('The API returned an invalid response.', response.status)
      }
      return payload as Result<Name, Status & keyof operations[Name]['responses']>
    } catch (error) {
      if (options.signal?.aborted) throw options.signal.reason
      if (deadline.aborted) throw new ApiError('The request timed out.', null)
      if (error instanceof ApiError) throw error
      throw new ApiError('The API returned an invalid response.', response.status)
    }
  }

  return {
    register: (body: RequestBody<'authRegister'>, options?: ReadOptions) =>
      request<'authRegister', 201>('POST', '/auth/register', 201, { body, signal: options?.signal }),
    login: (body: RequestBody<'authLogin'>, options?: ReadOptions) =>
      request<'authLogin', 200>('POST', '/auth/login', 200, { body, signal: options?.signal }),
    me: (options?: ReadOptions) => request<'authMe', 200>('GET', '/auth/me', 200, { signal: options?.signal }),
    logout: ({ csrfToken, signal }: WriteOptions) =>
      request<'authLogout', 204>('POST', '/auth/logout', 204, { csrfToken, signal }),
    listWorkspaces: (page: Page = {}, options?: ReadOptions) =>
      request<'workspaceList', 200>('GET', withPage('/workspaces', page), 200, { signal: options?.signal }),
    createWorkspace: (body: RequestBody<'workspaceCreate'>, { csrfToken, signal }: WriteOptions) =>
      request<'workspaceCreate', 201>('POST', '/workspaces', 201, { body, csrfToken, signal }),
    renameWorkspace: (workspaceId: string, body: RequestBody<'workspaceRename'>, { csrfToken, signal }: WriteOptions) =>
      request<'workspaceRename', 200>('PATCH', workspace(workspaceId), 200, { body, csrfToken, signal }),
    listMembers: (workspaceId: string, page: Page = {}, options?: ReadOptions) =>
      request<'workspaceMemberList', 200>('GET', withPage(`${workspace(workspaceId)}/members`, page), 200, { signal: options?.signal }),
    addMember: (workspaceId: string, body: RequestBody<'workspaceMemberAdd'>, { csrfToken, signal }: WriteOptions) =>
      request<'workspaceMemberAdd', 201>('POST', `${workspace(workspaceId)}/members`, 201, { body, csrfToken, signal }),
    updateMemberRole: (workspaceId: string, userId: string, body: RequestBody<'workspaceMemberUpdateRole'>, { csrfToken, signal }: WriteOptions) =>
      request<'workspaceMemberUpdateRole', 200>('PATCH', member(workspaceId, userId), 200, { body, csrfToken, signal }),
    removeMember: (workspaceId: string, userId: string, { csrfToken, signal }: WriteOptions) =>
      request<'workspaceMemberRemove', 204>('DELETE', member(workspaceId, userId), 204, { csrfToken, signal }),
    listKnowledgeBases: (workspaceId: string, page: Page = {}, options?: ReadOptions) =>
      request<'knowledgeBaseList', 200>('GET', withPage(`${workspace(workspaceId)}/kbs`, page), 200, { signal: options?.signal }),
    createKnowledgeBase: (workspaceId: string, body: RequestBody<'knowledgeBaseCreate'>, { csrfToken, signal }: WriteOptions) =>
      request<'knowledgeBaseCreate', 201>('POST', `${workspace(workspaceId)}/kbs`, 201, { body, csrfToken, signal }),
    renameKnowledgeBase: (workspaceId: string, kbId: string, body: RequestBody<'knowledgeBaseRename'>, { csrfToken, signal }: WriteOptions) =>
      request<'knowledgeBaseRename', 200>('PATCH', kb(workspaceId, kbId), 200, { body, csrfToken, signal }),
    deleteKnowledgeBase: (workspaceId: string, kbId: string, { csrfToken, signal }: WriteOptions) =>
      request<'knowledgeBaseDelete', 204>('DELETE', kb(workspaceId, kbId), 204, { csrfToken, signal }),
  }
}
