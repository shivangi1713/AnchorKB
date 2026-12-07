import { describe, expect, it } from 'vitest'
import { createQueryClient, queryKeys } from './query'

describe('query scope', () => {
  it('isolates data by user, workspace, resource and page', () => {
    const client = createQueryClient()
    const key = queryKeys.workspacePage('user-a', 'workspace-a', 'kbs', 0, 25)
    client.setQueryData(key, 'private record')
    for (const other of [
      queryKeys.workspacePage('user-b', 'workspace-a', 'kbs', 0, 25),
      queryKeys.workspacePage('user-a', 'workspace-b', 'kbs', 0, 25),
      queryKeys.workspacePage('user-a', 'workspace-a', 'members', 0, 25),
      queryKeys.workspacePage('user-a', 'workspace-a', 'kbs', 25, 25),
    ]) expect(client.getQueryData(other)).toBeUndefined()
    client.removeQueries({ queryKey: queryKeys.workspace('user-a', 'workspace-a') })
    expect(client.getQueryData(key)).toBeUndefined()
    client.clear()
  })

  it('does not enable automatic replays', () => {
    const client = createQueryClient()
    expect(client.getDefaultOptions()).toMatchObject({ queries: { retry: false }, mutations: { retry: false } })
  })
})
