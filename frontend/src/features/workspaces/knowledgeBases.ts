import { ApiError, createApiClient } from '../../api/client'
import type { components } from '../../api/schema'
import { workspaceIdPattern } from '../../app/routes'
import { WORKSPACE_PAGE_SIZE, workspaceName } from './workspaceData'
import type { Workspace } from './workspaceData'

export type KnowledgeBase = components['schemas']['KnowledgeBaseData']
export type KnowledgeBasePage = components['schemas']['KnowledgeBaseListResponse']
export type KnowledgeBaseChange =
  | { kind: 'create'; name: string }
  | { kind: 'rename'; id: string; name: string }
  | { kind: 'delete'; id: string }

const api = createApiClient((input, init) => globalThis.fetch(input, init))

export function canManageKnowledgeBases(role: Workspace['role']) {
  return role === 'admin' || role === 'manager'
}

function invalidResponse() {
  return new ApiError('AnchorKB received an invalid knowledge-base response.', null)
}

function checkRow(row: KnowledgeBase, workspace: string, target?: string) {
  if (!row || typeof row.id !== 'string' || !workspaceIdPattern.test(row.id)
    || row.workspace_id !== workspace || (target && row.id !== target)
    || typeof row.name !== 'string' || workspaceName(row.name) !== row.name
    || typeof row.created_at !== 'string' || !Number.isFinite(Date.parse(row.created_at))) {
    throw invalidResponse()
  }
  return { id: row.id, workspace_id: row.workspace_id, name: row.name, created_at: row.created_at }
}

export async function listKnowledgeBases(workspace: string, offset: number, signal: AbortSignal) {
  const limit = WORKSPACE_PAGE_SIZE
  const result = await api.listKnowledgeBases(workspace, { offset, limit }, { signal })
  const { data, page } = result
  if (!Array.isArray(data) || !page || page.offset !== offset || page.limit !== limit
    || !Number.isSafeInteger(page.total) || page.total < 0
    || data.length !== Math.min(limit, Math.max(0, page.total - offset))) throw invalidResponse()
  return { ...result, data: data.map(row => checkRow(row, workspace)) }
}

export async function changeKnowledgeBase(workspace: string, change: KnowledgeBaseChange, csrfToken: string, signal: AbortSignal) {
  const options = { csrfToken, signal }
  if (change.kind === 'delete') {
    await api.deleteKnowledgeBase(workspace, change.id, options)
    return
  }
  const result = change.kind === 'create'
    ? await api.createKnowledgeBase(workspace, { name: change.name }, options)
    : await api.renameKnowledgeBase(workspace, change.id, { name: change.name }, options)
  return checkRow(result.data, workspace, change.kind === 'rename' ? change.id : undefined)
}

const pending = new WeakMap<AbortSignal, Set<string>>()

export function beginKnowledgeBaseWrite(signal: AbortSignal, workspace: string) {
  if (signal.aborted) return
  const scopes = pending.get(signal) ?? new Set<string>()
  pending.set(signal, scopes)
  if (scopes.has(workspace)) return
  scopes.add(workspace)
  return () => { scopes.delete(workspace) }
}

export function knowledgeBaseError(error: unknown, action?: KnowledgeBaseChange['kind']) {
  const status = error instanceof ApiError ? error.status : null
  if (status === 409) return action === 'delete'
    ? 'This knowledge base contains documents. Only empty knowledge bases can be deleted.'
    : 'A knowledge base with this name already exists.'
  if (status === 403) return 'You no longer have permission to make this change.'
  if (status === 404) return 'This knowledge base is no longer available.'
  if (status === 422 && action) return 'Enter a valid name with 2 to 100 characters.'
  if (status === 429) {
    const wait = error instanceof ApiError && error.retryAfter
    return wait ? 'Too many requests. Try again in ' + wait + ' seconds.' : 'Too many requests. Try again later.'
  }
  return action ? 'The change could not be confirmed. Refresh the list before trying again.'
    : 'Knowledge bases could not be loaded. Check your connection and try again.'
}
