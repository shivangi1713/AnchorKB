import type { QueryClient } from '@tanstack/react-query'
import { ApiError, createApiClient } from '../../api/client'
import type { components } from '../../api/schema'
import { queryKeys } from '../../app/query'
import { MEMBER_PAGE_SIZE, workspaceIdPattern } from '../../app/routes'

export type Member = components['schemas']['MemberData']
export type MemberPage = components['schemas']['MemberListResponse']
export type MemberRole = Member['role']
export const memberRoles = { admin: 'Administrator', manager: 'Manager', member: 'Member' } as const
export type MemberChange =
  | { kind: 'add'; email: string; role: MemberRole }
  | { kind: 'role'; member: Member; role: MemberRole }
  | { kind: 'remove'; member: Member }

const api = createApiClient((input, init) => globalThis.fetch(input, init))

export function memberRole(value: string): value is MemberRole {
  return Object.hasOwn(memberRoles, value)
}

function invalidResponse() {
  return new ApiError('AnchorKB received an invalid membership response.', null)
}

function checkedMember(row: Member) {
  if (!row || typeof row.user_id !== 'string' || !workspaceIdPattern.test(row.user_id) ||
    typeof row.email !== 'string' || !row.email || !memberRole(row.role) ||
    typeof row.created_at !== 'string' || !Number.isFinite(Date.parse(row.created_at))) throw invalidResponse()
  return { user_id: row.user_id.toLowerCase(), email: row.email, role: row.role, created_at: row.created_at }
}

export async function readMembers(workspace: string, offset: number, signal: AbortSignal) {
  const result = await api.listMembers(workspace, { offset, limit: MEMBER_PAGE_SIZE }, { signal })
  const { data, page } = result
  if (!Array.isArray(data) || !page || page.offset !== offset || page.limit !== MEMBER_PAGE_SIZE ||
    !Number.isSafeInteger(page.total) || page.total < 0 ||
    data.length !== Math.min(page.limit, Math.max(0, page.total - offset))) throw invalidResponse()
  return { ...result, data: data.map(checkedMember) }
}

export async function changeMember(workspace: string, change: MemberChange, csrfToken: string, signal: AbortSignal) {
  const options = { csrfToken, signal }
  if (change.kind === 'remove') {
    await api.removeMember(workspace, change.member.user_id, options)
    return
  }
  const result = change.kind === 'add'
    ? await api.addMember(workspace, { email: change.email, role: change.role }, options)
    : await api.updateMemberRole(workspace, change.member.user_id, { role: change.role }, options)
  const member = checkedMember(result.data)
  if (member.role !== change.role || (change.kind === 'role' && member.user_id !== change.member.user_id)) throw invalidResponse()
  return member
}

export function clearMemberPages(client: QueryClient, user: string, workspace: string) {
  const filter = { queryKey: queryKeys.workspaceResource(user, workspace, 'members') }
  void client.cancelQueries(filter)
  client.removeQueries(filter)
}

const pending = new WeakMap<AbortSignal, Set<string>>()

export function startMemberWrite(signal: AbortSignal, workspace: string) {
  if (signal.aborted) return
  const scopes = pending.get(signal) ?? new Set<string>()
  pending.set(signal, scopes)
  if (scopes.has(workspace)) return
  scopes.add(workspace)
  return () => { scopes.delete(workspace) }
}

export function selfAccessChange(change: MemberChange, actor: string) {
  if (change.kind === 'add' || change.member.user_id !== actor) return
  if (change.kind === 'remove') return 'removed'
  if (change.role !== 'admin') return 'demoted'
}

export function memberFailure(error: unknown, change?: MemberChange) {
  const status = error instanceof ApiError ? error.status : null
  if (status === 403) return 'This action is forbidden. Workspace access was checked again.'
  if (status === 404) {
    if (change?.kind === 'add') return 'No registered account was found for that email.'
    return 'The requested membership is unavailable.'
  }
  if (status === 409) return change?.kind === 'add'
    ? 'That account is already a member.'
    : 'This workspace must keep at least one administrator.'
  if (status === 422) return 'Check the email address or role and try again.'
  if (status === 429) {
    const wait = error instanceof ApiError && error.retryAfter
    return wait ? 'Too many requests. Try again in ' + wait + ' seconds.' : 'Too many requests. Try again later.'
  }
  return change ? 'The change could not be confirmed. Refresh members before trying again.'
    : 'Members could not be loaded. Check the connection and try again.'
}
