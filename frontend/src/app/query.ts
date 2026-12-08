import { QueryClient } from '@tanstack/react-query'

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 30_000, gcTime: 60_000 },
      mutations: { retry: false },
    },
  })
}

export const queryKeys = {
  user: (userId: string) => ['user', userId] as const,
  workspaceLists: (userId: string) => [...queryKeys.user(userId), 'workspaces'] as const,
  workspaceList: (userId: string, offset: number, limit: number) =>
    [...queryKeys.workspaceLists(userId), { offset, limit }] as const,
  workspace: (userId: string, workspaceId: string) =>
    [...queryKeys.user(userId), 'workspace', workspaceId] as const,
  workspaceResource: (userId: string, workspaceId: string, resource: 'members' | 'kbs') =>
    [...queryKeys.workspace(userId, workspaceId), resource] as const,
  workspacePage: (userId: string, workspaceId: string, resource: 'members' | 'kbs', offset: number, limit: number) =>
    [...queryKeys.workspaceResource(userId, workspaceId, resource), { offset, limit }] as const,
}
