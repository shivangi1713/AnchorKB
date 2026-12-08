import { QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { safeReturnPath } from '../../app/authForm'
import { createQueryClient, queryKeys } from '../../app/query'
import { knowledgeBasesPath } from '../../app/routes'
import { KnowledgeBasesPage } from './KnowledgeBasesPage'
import { beginKnowledgeBaseWrite, changeKnowledgeBase, knowledgeBaseError, listKnowledgeBases } from './knowledgeBases'
import type { KnowledgeBase } from './knowledgeBases'
import { lastWorkspaceOffset, workspaceName } from './workspaceData'

const w = '01900000-0000-4000-8000-000000000001'
const k = '01900000-0000-4000-8000-000000000002'
const other = '01900000-0000-4000-8000-000000000003'
const row: KnowledgeBase = { id: k, workspace_id: w, name: 'Example knowledge base', created_at: '2026-01-01T00:00:00Z' }
const data = (rows: KnowledgeBase[], offset = 0, total = rows.length) =>
  ({ data: rows, page: { offset, limit: 25, total }, request_id: w })
const signal = () => new AbortController().signal
afterEach(() => vi.unstubAllGlobals())

function render(role: 'admin' | 'manager' | 'member', checking = false, cached: KnowledgeBase[] | null = [row]) {
  const queries = createQueryClient()
  const scope = { auth: { state: { user: { id: other }, signal: signal() } }, workspace: { id: w, role }, checking }
  if (cached) queries.setQueryData(queryKeys.workspacePage(other, w, 'kbs', 0, 25), data(cached))
  return renderToStaticMarkup(<QueryClientProvider client={queries}>
    <MemoryRouter initialEntries={[knowledgeBasesPath(w)]}>
      <Routes><Route path="/w/:w" element={<Outlet context={scope} />}>
        <Route path="kbs" element={<KnowledgeBasesPage />} />
      </Route></Routes>
    </MemoryRouter>
  </QueryClientProvider>)
}

describe('knowledge-base dashboard', () => {
  it.each(['admin', 'manager', 'member'] as const)('renders scoped data and role-aware controls for %s', role => {
    const html = render(role)
    expect(html).toContain(row.name)
    for (const action of ['Create knowledge base', 'Rename ' + row.name, 'Delete ' + row.name]) {
      expect(html.includes(action)).toBe(role !== 'member')
    }
  })

  it('hides cached data and actions while workspace access is checked', () => {
    const html = render('admin', true)
    expect(html).toContain('Checking workspace access')
    expect(html).not.toContain(row.name)
    expect(html).not.toContain('Create knowledge base')
  })

  it('announces loading before a result exists', () => {
    expect(render('member', false, null)).toContain('Loading knowledge bases')
  })

  it('announces an empty result with controls for the permitted role', () => {
    expect(render('admin', false, [])).toContain('No knowledge bases yet.')
    expect(render('member', false, [])).not.toContain('Create knowledge base')
  })

  it('accepts only recognized internal KB returns and valid pagination', () => {
    expect(safeReturnPath(knowledgeBasesPath(w, 25))).toBe(knowledgeBasesPath(w, 25))
    expect(safeReturnPath(knowledgeBasesPath(w, 27))).toBe(knowledgeBasesPath(w))
    expect(safeReturnPath(knowledgeBasesPath(w, 25) + '&next=//external.test')).toBeUndefined()
    expect(safeReturnPath('//external.test' + knowledgeBasesPath(w))).toBeUndefined()
    expect(lastWorkspaceOffset(25)).toBe(0)
    expect(lastWorkspaceOffset(26)).toBe(25)
  })

  it('uses the backend-aligned trimmed Unicode name validation', () => {
    expect(workspaceName('  Knowledge  ')).toBe('Knowledge')
    expect(workspaceName('🧪'.repeat(100))).toBe('🧪'.repeat(100))
    expect(workspaceName('🧪'.repeat(101))).toBeUndefined()
    expect(workspaceName('a\0b')).toBeUndefined()
  })
})

describe('E12–E15 transport and scoped writes', () => {
  it('keeps server order and the scoped total including out-of-range pages', async () => {
    const ordered = data([{ ...row, id: other, name: 'Zulu' }, { ...row, name: 'Alpha' }], 25, 27)
    const empty = data([], 50, 27)
    const fetch = vi.fn().mockResolvedValueOnce(Response.json(ordered)).mockResolvedValueOnce(Response.json(empty))
    vi.stubGlobal('fetch', fetch)
    expect(await listKnowledgeBases(w, 25, signal())).toEqual(ordered)
    expect(await listKnowledgeBases(w, 50, signal())).toEqual(empty)
    expect(fetch.mock.calls[0][0]).toBe('/api/v1/workspaces/' + w + '/kbs?offset=25&limit=25')
  })

  it('rejects a row from another workspace and mismatched pagination', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(data([{ ...row, workspace_id: other }])))
      .mockResolvedValueOnce(Response.json(data([row], 25, 10))))
    await expect(listKnowledgeBases(w, 0, signal())).rejects.toBeInstanceOf(ApiError)
    await expect(listKnowledgeBases(w, 25, signal())).rejects.toBeInstanceOf(ApiError)
  })

  it('uses CSRF for create, rename and empty-204 deletion and keeps the rename UUID', async () => {
    const renamed = { ...row, name: 'Updated name' }
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ data: row, request_id: w }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ data: renamed, request_id: w }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)
    const csrf = 'd'.repeat(64)
    expect(await changeKnowledgeBase(w, { kind: 'create', name: row.name }, csrf, signal())).toEqual(row)
    expect(await changeKnowledgeBase(w, { kind: 'rename', id: k, name: renamed.name }, csrf, signal())).toEqual(renamed)
    await expect(changeKnowledgeBase(w, { kind: 'delete', id: k }, csrf, signal())).resolves.toBeUndefined()
    expect(fetch.mock.calls.map(([path, init]) => [path, init.method, init.headers.get('X-CSRF-Token')])).toEqual([
      ['/api/v1/workspaces/' + w + '/kbs', 'POST', csrf],
      ['/api/v1/workspaces/' + w + '/kbs/' + k, 'PATCH', csrf],
      ['/api/v1/workspaces/' + w + '/kbs/' + k, 'DELETE', csrf],
    ])
  })

  it('rejects a successful rename payload with the wrong KB UUID', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ data: { ...row, id: other }, request_id: w })))
    await expect(changeKnowledgeBase(w, { kind: 'rename', id: k, name: row.name }, 'd'.repeat(64), signal()))
      .rejects.toBeInstanceOf(ApiError)
  })

  it('preserves conflict status and separates name conflict from nonempty deletion', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(Response.json({ detail: 'private body' }, { status: 409 }))))
    const conflict = await changeKnowledgeBase(w, { kind: 'delete', id: k }, 'd'.repeat(64), signal()).catch(error => error)
    expect(conflict).toMatchObject({ status: 409 })
    expect(knowledgeBaseError(conflict, 'delete')).toContain('contains documents')
    expect(knowledgeBaseError(conflict, 'rename')).toContain('already exists')
    expect(knowledgeBaseError(conflict, 'create')).not.toContain('private body')
  })

  it('prevents duplicate writes across revisits while isolating workspaces and auth generations', () => {
    const session = new AbortController()
    const finish = beginKnowledgeBaseWrite(session.signal, w)
    expect(finish).toBeTypeOf('function')
    expect(beginKnowledgeBaseWrite(session.signal, w)).toBeUndefined()
    expect(beginKnowledgeBaseWrite(session.signal, other)).toBeTypeOf('function')
    expect(beginKnowledgeBaseWrite(signal(), w)).toBeTypeOf('function')
    finish?.()
    expect(beginKnowledgeBaseWrite(session.signal, w)).toBeTypeOf('function')
    session.abort()
    expect(beginKnowledgeBaseWrite(session.signal, w)).toBeUndefined()
  })

  it('rejects a late noncooperative response after cancellation', async () => {
    const controller = new AbortController()
    vi.stubGlobal('fetch', vi.fn(async () => {
      controller.abort()
      return Response.json(data([row]))
    }))
    await expect(listKnowledgeBases(w, 0, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('invalidates the original KB pages without disturbing other users or resources', async () => {
    const queries = createQueryClient()
    const original = queryKeys.workspacePage(other, w, 'kbs', 0, 25)
    const later = queryKeys.workspacePage(other, w, 'kbs', 25, 25)
    const untouched = [queryKeys.workspacePage(w, w, 'kbs', 0, 25), queryKeys.workspacePage(other, k, 'kbs', 0, 25),
      queryKeys.workspacePage(other, w, 'members', 0, 25)]
    for (const key of [original, later, ...untouched]) queries.setQueryData(key, data([]))
    await queries.invalidateQueries({ queryKey: queryKeys.workspaceResource(other, w, 'kbs') })
    expect(queries.getQueryState(original)?.isInvalidated).toBe(true)
    expect(queries.getQueryState(later)?.isInvalidated).toBe(true)
    for (const key of untouched) expect(queries.getQueryState(key)?.isInvalidated).toBe(false)
    queries.removeQueries({ queryKey: queryKeys.user(other) })
    expect(queries.getQueryState(original)).toBeUndefined()
    expect(queries.getQueryState(untouched[0])).toBeDefined()
    queries.clear()
  })
})
