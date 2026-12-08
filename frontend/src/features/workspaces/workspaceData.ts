import type { components } from '../../api/schema'
import { ApiError, createApiClient } from '../../api/client'
import { routes, workspaceIdPattern } from '../../app/routes'

export type Workspace = components['schemas']['WorkspaceData']
export type WorkspacePage = components['schemas']['WorkspaceListResponse']
export const WORKSPACE_PAGE_SIZE = 25
const SCAN_PAGE_SIZE = 100
const workspaceApi = createApiClient((input, init) => globalThis.fetch(input, init))

export function workspaceOffset(params: URLSearchParams) {
  const entries = params.getAll('offset')
  if (entries.length !== 1 || !/^\d+$/.test(entries[0])) return 0
  const offset = Number(entries[0])
  return Number.isSafeInteger(offset) && offset % WORKSPACE_PAGE_SIZE === 0 ? offset : 0
}

export function workspaceListPath(offset: number) {
  return offset === 0 ? routes.workspaces : `${routes.workspaces}?offset=${offset}`
}

export function lastWorkspaceOffset(total: number) {
  return total > 0 ? Math.floor((total - 1) / WORKSPACE_PAGE_SIZE) * WORKSPACE_PAGE_SIZE : 0
}

export function workspaceName(input: string) {
  // Match the Unicode White_Space trimming used by the API's Pydantic validator.
  const name = input.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
  const length = [...name].length
  return length >= 2 && length <= 100 && !name.includes('\0') ? name : undefined
}

function invalidWorkspaceResponse() {
  return new ApiError('AnchorKB received an invalid workspace response.', null)
}

function parseWorkspace(row: Workspace): Workspace {
  if (!row || typeof row.id !== 'string' || !workspaceIdPattern.test(row.id)
    || typeof row.name !== 'string' || !workspaceName(row.name)
    || !['admin', 'manager', 'member'].includes(row.role)
    || typeof row.created_at !== 'string' || !Number.isFinite(Date.parse(row.created_at))) {
    throw invalidWorkspaceResponse()
  }
  return { id: row.id.toLowerCase(), name: row.name, role: row.role, created_at: row.created_at }
}

export async function readWorkspacePage(offset: number, limit: number, signal: AbortSignal): Promise<WorkspacePage> {
  const result = await workspaceApi.listWorkspaces({ offset, limit }, { signal })
  const { data, page } = result
  if (!Array.isArray(data) || !page || page.offset !== offset || page.limit !== limit
    || !Number.isSafeInteger(page.total) || page.total < 0 || data.length !== Math.min(limit, Math.max(0, page.total - offset))) {
    throw invalidWorkspaceResponse()
  }
  return { ...result, data: data.map(parseWorkspace) }
}

export async function resolveWorkspace(id: string, signal: AbortSignal, read = readWorkspacePage) {
  if (!workspaceIdPattern.test(id)) return null
  const target = id.toLowerCase()
  let offset = 0
  while (true) {
    signal.throwIfAborted()
    const { data, page } = await read(offset, SCAN_PAGE_SIZE, signal)
    signal.throwIfAborted()
    const workspace = data.find(row => row.id === target)
    if (workspace) return workspace
    if (offset + data.length >= page.total || data.length === 0) return null
    offset += page.limit
  }
}

export async function saveWorkspace(id: string | null, name: string, csrfToken: string, signal: AbortSignal) {
  const options = { csrfToken, signal }
  const result = id
    ? await workspaceApi.renameWorkspace(id, { name }, options)
    : await workspaceApi.createWorkspace({ name }, options)
  const workspace = parseWorkspace(result.data)
  if ((id && workspace.id !== id) || workspace.role !== 'admin') throw invalidWorkspaceResponse()
  return workspace
}
