import { useQuery } from '@tanstack/react-query'
import { ApiError } from '../../api/client'
import { useAuth } from '../../app/AuthProvider'
import type { AuthSession, AuthState } from '../../app/authSession'
import { queryKeys } from '../../app/query'
import { readWorkspacePage, resolveWorkspace, WORKSPACE_PAGE_SIZE } from './workspaceData'

export type WorkspaceAuth = { session: AuthSession; state: Extract<AuthState, { kind: 'authenticated' }> }

export function useWorkspaceAuth(): WorkspaceAuth | null {
  const { session, state } = useAuth()
  return session && state.kind === 'authenticated' ? { session, state } : null
}

export async function protectedWorkspaceRead<T>(auth: WorkspaceAuth, querySignal: AbortSignal,
  read: (signal: AbortSignal) => Promise<T>) {
  const captured = auth.state.signal
  const signal = AbortSignal.any([captured, querySignal])
  try {
    signal.throwIfAborted()
    const result = await read(signal)
    signal.throwIfAborted()
    return result
  } catch (error) {
    if (signal.aborted) throw signal.reason
    if (error instanceof ApiError && error.status === 401) auth.session.expire(captured)
    throw error
  }
}

export function useWorkspacePage(auth: WorkspaceAuth, offset: number) {
  return useQuery({
    queryKey: queryKeys.workspaceList(auth.state.user.id, offset, WORKSPACE_PAGE_SIZE),
    queryFn: ({ signal }) => protectedWorkspaceRead(auth, signal, request => readWorkspacePage(offset, WORKSPACE_PAGE_SIZE, request)),
    staleTime: 0,
  })
}

export function useWorkspaceScope(auth: WorkspaceAuth, id: string) {
  return useQuery({
    queryKey: queryKeys.workspace(auth.state.user.id, id),
    queryFn: ({ signal }) => protectedWorkspaceRead(auth, signal, request => resolveWorkspace(id, request)),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  })
}
