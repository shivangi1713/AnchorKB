import { QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { createQueryClient } from '../../app/query'
import { WorkspaceRoute, WorkspaceSettings, WorkspaceSummary, WorkspacesPage } from './WorkspacePages'
import type { Workspace, WorkspacePage } from './workspaceData'

const { mocks } = vi.hoisted(() => ({ mocks: {
  page: vi.fn(), scope: vi.fn(), auth: vi.fn(), refresh: vi.fn(), members: vi.fn(),
} }))
vi.mock('./workspaceQueries', () => ({
  useWorkspaceAuth: mocks.auth, useWorkspacePage: mocks.page, useWorkspaceScope: mocks.scope,
}))
vi.mock('./WorkspaceMembers', () => ({ WorkspaceMembers: mocks.members }))

const id = '01900100-0190-4130-8000-000000000001'
const workspace: Workspace = { id, name: 'Workspace North', role: 'admin', created_at: '2026-01-01T00:00:00Z' }

function render(path: string) {
  const client = createQueryClient()
  return renderToStaticMarkup(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/workspaces" element={<WorkspacesPage />} />
        <Route path="/w/:w" element={<WorkspaceRoute />}>
          <Route index element={<WorkspaceSummary />} />
          <Route path="settings" element={<WorkspaceSettings />} />
        </Route>
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>)
}

function page(data: Workspace[], offset = 0, total = data.length): WorkspacePage {
  return { data, page: { total, limit: 25, offset }, request_id: id }
}

beforeEach(() => {
  mocks.auth.mockReturnValue({ state: { user: { id }, signal: new AbortController().signal } })
  mocks.page.mockReturnValue({ data: page([]), refetch: mocks.refresh })
  mocks.scope.mockReturnValue({ isFetchedAfterMount: true, data: workspace, refetch: mocks.refresh })
  mocks.members.mockReset().mockReturnValue(<h2>Members</h2>)
})

describe('workspace dashboard and route states', () => {
  it('shows the empty state and a labeled first-workspace form', () => {
    const html = render('/workspaces')
    expect(html).toContain('No workspaces yet')
    expect(html).toContain('for="workspace-name"')
    expect(html).toContain('Create workspace')
  })

  it('displays the requested URL page in server order with a membership-scoped total', () => {
    const next = { ...workspace, id: '01900100-0190-4130-8000-000000000002', name: 'Workspace South', role: 'manager' as const }
    mocks.page.mockReturnValue({ data: page([next, workspace], 25, 27) })
    const html = render('/workspaces?offset=25')
    expect(mocks.page).toHaveBeenLastCalledWith(expect.anything(), 25)
    expect(html.indexOf(next.name)).toBeLessThan(html.indexOf(workspace.name))
    expect(html).toContain('Showing 26–27 of 27')
    expect(html).toContain('Manager')
  })

  it('keeps cached scope information hidden while checking a direct link', () => {
    mocks.scope.mockReturnValue({ isFetchedAfterMount: false, isFetching: true, data: workspace })
    const html = render(`/w/${id}`)
    expect(html).toContain('Checking workspaces')
    expect(html).not.toContain(workspace.name)
    expect(html).not.toContain('Switch workspace')
    expect(mocks.members).not.toHaveBeenCalled()
  })

  it('offers missing-workspace recovery without rendering workspace data', () => {
    mocks.scope.mockReturnValue({ isFetchedAfterMount: true, data: null })
    const html = render(`/w/${id}`)
    expect(html).toContain('Workspace unavailable')
    expect(html).toContain('Back to workspaces')
    expect(html).not.toContain('Administrator')
  })

  it('offers a retry on a scope failure even with cached data', () => {
    mocks.scope.mockReturnValue({ isFetchedAfterMount: true, isError: true, data: workspace, error: new ApiError('Private response text', 503) })
    const html = render(`/w/${id}`)
    expect(html).toContain('role="alert"')
    expect(html).toContain('Retry')
    expect(html).not.toContain('Private response text')
    expect(html).not.toContain(workspace.name)
  })

  it('offers an accessible switcher and rename only to a verified administrator', () => {
    const html = render(`/w/${id}/settings`)
    expect(html).toContain('Workspace settings')
    expect(html).toContain('Save name')
    expect(html).toContain('<h2>Members</h2>')
    expect(html).toContain('aria-controls="workspace-picker-panel"')
  })

  it.each(['manager', 'member'])('preserves summary access and denies settings to a verified %s', role => {
    mocks.scope.mockReturnValue({ isFetchedAfterMount: true, data: { ...workspace, role } })
    expect(render(`/w/${id}`)).toContain('Workspace summary')
    const html = render(`/w/${id}/settings`)
    expect(html).toContain('Settings unavailable')
    expect(html).not.toContain('Save name')
    expect(mocks.members).not.toHaveBeenCalled()
  })
})
