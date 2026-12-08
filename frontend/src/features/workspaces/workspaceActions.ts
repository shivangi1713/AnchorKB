import { ApiError } from '../../api/client'
import type { Workspace } from './workspaceData'

export type WorkspaceWriter = (id: string | null, name: string, csrf: string, signal: AbortSignal) => Promise<Workspace>

const writes = new WeakMap<AbortSignal, Set<string | null>>()

export async function performWorkspaceWrite(options: {
  id: string | null
  name: string
  csrf: string
  signal: AbortSignal
  write: WorkspaceWriter
  isCurrent: () => boolean
  onSuccess: (workspace: Workspace) => void
  onFailure: (error: unknown) => void
  refreshOriginal: (error?: unknown) => void
  expire: () => void
}) {
  const { id, name, csrf, signal, write, isCurrent, onSuccess, onFailure, refreshOriginal, expire } = options
  if (signal.aborted) return
  const active = writes.get(signal) ?? new Set<string | null>()
  writes.set(signal, active)
  if (active.has(id)) {
    if (isCurrent()) onFailure(new ApiError('A workspace change is still in progress.', 409))
    return
  }
  active.add(id)
  try {
    // The auth signal can stop delivery on logout. Leaving a workspace alone does not cancel the write.
    const workspace = await write(id, name, csrf, signal)
    if (signal.aborted) return
    refreshOriginal()
    if (isCurrent()) onSuccess(workspace)
  } catch (error) {
    if (signal.aborted) return
    if (error instanceof ApiError && error.status === 401) {
      expire()
      return
    }
    refreshOriginal(error)
    if (isCurrent()) onFailure(error)
  } finally {
    active.delete(id)
  }
}

export function workspaceFailure(error: unknown, writing = false) {
  const status = error instanceof ApiError ? error.status : null
  if (status === 403) return 'This action is no longer allowed. Workspace access is being checked again.'
  if (status === 404) return 'This workspace is unavailable.'
  if (status === 409) return 'A workspace change is still in progress. Refresh before trying again.'
  if (status === 422) return 'Check the workspace name and try again.'
  if (status === 429) {
    const seconds = error instanceof ApiError ? error.retryAfter : undefined
    return seconds ? `Too many requests. Try again in ${seconds} seconds.` : 'Too many requests. Try again later.'
  }
  return writing
    ? 'The change could not be confirmed. Refresh the workspace before trying again.'
    : 'Workspaces could not be loaded. Check the connection and try again.'
}
