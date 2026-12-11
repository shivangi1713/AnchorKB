import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, NavLink, Outlet, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router'
import { ApiError } from '../../api/client'
import { queryKeys } from '../../app/query'
import { knowledgeBasesPath, routes, workspacePath } from '../../app/routes'
import { performWorkspaceWrite, workspaceFailure } from './workspaceActions'
import { lastWorkspaceOffset, saveWorkspace, workspaceListPath, workspaceName, workspaceOffset } from './workspaceData'
import type { Workspace, WorkspacePage } from './workspaceData'
import { useWorkspaceAuth, useWorkspacePage, useWorkspaceScope } from './workspaceQueries'
import type { WorkspaceAuth } from './workspaceQueries'
import { WorkspaceMembers } from './WorkspaceMembers'

const roles = { admin: 'Administrator', manager: 'Manager', member: 'Member' } as const

export function WorkspaceRole({ role }: { role: Workspace['role'] }) {
  return <span className="status-badge workspace-role">{roles[role]}</span>
}

function WorkspaceFeedback({ error, retry, loading }: { error?: unknown; retry: () => void; loading: boolean }) {
  const retryAfter = error instanceof ApiError && error.status === 429 ? error.retryAfter : undefined
  const [waiting, setWaiting] = useState(Boolean(retryAfter))
  useEffect(() => {
    if (!retryAfter) return
    const timeout = window.setTimeout(() => setWaiting(false), retryAfter * 1_000)
    return () => window.clearTimeout(timeout)
  }, [retryAfter])
  if (loading) return <p className="workspace-status" role="status">Checking workspaces…</p>
  return <div className="workspace-status">
    <p className="auth-feedback auth-error" role="alert">{workspaceFailure(error)}</p>
    <button className="button button-secondary" type="button" onClick={retry} disabled={waiting}>Retry</button>
  </div>
}

function WorkspacePagination({ page, onPage }: { page: WorkspacePage['page']; onPage: (offset: number) => void }) {
  const { offset, limit, total } = page
  if (total === 0) return null
  const last = Math.min(offset + limit, total)
  return <nav className="workspace-pagination" aria-label="Workspace pages">
    <p role="status">Showing {offset + 1}–{last} of {total}</p>
    <div>
      <button className="button button-secondary" type="button" disabled={!offset}
        onClick={() => onPage(Math.max(0, offset - limit))}>Previous</button>
      <button className="button button-secondary" type="button" disabled={last === total}
        onClick={() => onPage(offset + limit)}>Next</button>
    </div>
  </nav>
}

function WorkspaceLinks({ data, activeId }: { data: Workspace[]; activeId?: string }) {
  return <ul className="workspace-list">
    {data.map(workspace => <li key={workspace.id}>
      <Link className="workspace-link" to={workspacePath(workspace.id)}
        aria-current={activeId === workspace.id ? 'page' : undefined}>
        <span>{workspace.name}</span><WorkspaceRole role={workspace.role} />
      </Link>
    </li>)}
  </ul>
}

function PickerPages({ auth, activeId, focusPanel }: {
  auth: WorkspaceAuth; activeId: string; focusPanel: () => void
}) {
  const [offset, setOffset] = useState(0)
  const query = useWorkspacePage(auth, offset)
  function changePage(nextOffset: number) {
    focusPanel()
    setOffset(nextOffset)
  }
  if (query.isError || query.isFetching || !query.data) return <WorkspaceFeedback key={query.errorUpdatedAt}
    error={query.error} retry={() => {
      focusPanel()
      void query.refetch()
    }} loading={query.isFetching} />
  const lastOffset = lastWorkspaceOffset(query.data.page.total)
  if (offset > lastOffset) return <button className="button button-secondary" type="button"
    onClick={() => changePage(lastOffset)}>Return to available workspaces</button>
  return <>
    <WorkspaceLinks data={query.data.data} activeId={activeId} />
    <WorkspacePagination page={query.data.page} onPage={changePage} />
  </>
}

function WorkspacePicker({ auth, id }: { auth: WorkspaceAuth; id: string }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  return <div className="workspace-picker" onKeyDown={event => {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      setOpen(false)
      trigger.current?.focus()
    }
  }}>
    <button ref={trigger} className="button button-secondary" type="button" aria-expanded={open}
      aria-controls="workspace-picker-panel" onClick={() => setOpen(!open)}>Switch workspace</button>
    <div id="workspace-picker-panel" ref={panel} role="region" aria-label="Available workspaces" tabIndex={-1} hidden={!open}>
      {open && <PickerPages auth={auth} activeId={id} focusPanel={() => {
        if (!panel.current) return
        panel.current.focus()
        panel.current.scrollTop = 0
      }} />}
    </div>
  </div>
}

function WorkspaceNameForm({ auth, workspace, onSaved, refresh }: {
  auth: WorkspaceAuth; workspace?: Workspace; onSaved: (workspace: Workspace) => void; refresh: () => Promise<{ isError: boolean }>
}) {
  const client = useQueryClient()
  const [notice, setNotice] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [pending, setPending] = useState(false)
  const [refreshRequired, setRefreshRequired] = useState(false)
  const [retryUntil, setRetryUntil] = useState(0)
  const active = useRef(false)
  const submitting = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const id = workspace?.id ?? null
  const { user, signal } = auth.state

  useLayoutEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  useEffect(() => {
    if (retryUntil === 0) return
    const timer = window.setTimeout(() => setRetryUntil(0), Math.max(0, retryUntil - Date.now()))
    return () => window.clearTimeout(timer)
  }, [retryUntil])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current || refreshRequired || retryUntil) return
    const name = workspaceName(input.current?.value ?? '')
    setNotice('')
    setInvalid(!name)
    if (!name) {
      input.current?.focus()
      return
    }
    const csrf = auth.session.getCsrfToken(signal)
    if (!csrf) return
    submitting.current = true
    setPending(true)
    try {
      await performWorkspaceWrite({
        id, name, csrf, signal, write: saveWorkspace,
        isCurrent: () => active.current && !signal.aborted,
        onSuccess: onSaved,
        expire: () => auth.session.expire(signal),
        refreshOriginal(error) {
          const status = error instanceof ApiError ? error.status : undefined
          if (status === 409 || status === 422 || status === 429) return
          const recheck = status === 403 || status === 404
          if (recheck) client.removeQueries({ queryKey: queryKeys.workspaceLists(user.id), type: 'inactive' })
          void client.invalidateQueries({ queryKey: queryKeys.workspaceLists(user.id), refetchType: recheck ? 'active' : 'none' })
          if (id && (!active.current || recheck)) {
            const key = queryKeys.workspace(user.id, id)
            if (status === 404 && active.current) {
              void client.cancelQueries({ queryKey: key, exact: true }, { revert: false, silent: true })
              client.setQueryData(key, null)
            }
            void client.invalidateQueries({ queryKey: key, exact: true })
          }
        },
        onFailure(error) {
          const status = error instanceof ApiError ? error.status : null
          setNotice(workspaceFailure(error, true))
          if (status === 422) {
            setInvalid(true)
            input.current?.focus()
          }
          if (!status || status === 403 || status >= 500) setRefreshRequired(true)
          if (status === 429 && error instanceof ApiError && error.retryAfter) {
            setRetryUntil(Date.now() + error.retryAfter * 1_000)
          }
        },
      })
    } finally {
      submitting.current = false
      if (active.current && !signal.aborted) setPending(false)
    }
  }

  return <form className="workspace-form" noValidate aria-busy={pending} onSubmit={event => void submit(event)}>
    <div className="auth-field">
      <label htmlFor="workspace-name">Workspace name</label>
      <input id="workspace-name" name="workspace-name" required ref={input} key={workspace?.name} defaultValue={workspace?.name}
        readOnly={pending} aria-invalid={invalid} aria-describedby={invalid ? 'workspace-name-error' : 'workspace-name-help'}
        onChange={() => { setInvalid(false); setNotice('') }} />
      {invalid ? <p id="workspace-name-error" className="field-error" role="alert">{notice || 'Enter a name with 2 to 100 characters.'}</p>
        : <p id="workspace-name-help">Use 2 to 100 characters.</p>}
    </div>
    {notice && !invalid && <p className="auth-feedback auth-error" role="alert">{notice}</p>}
    <div className="workspace-actions">
      <button className="button button-primary" type="submit" disabled={pending || refreshRequired || retryUntil > 0}>
        {pending ? 'Saving…' : workspace ? 'Save name' : 'Create workspace'}
      </button>
      {refreshRequired && <button className="button button-secondary" type="button" onClick={() => {
        void refresh().then(result => {
          if (active.current && !signal.aborted && !result.isError) setRefreshRequired(false)
        })
      }}>Refresh workspace data</button>}
    </div>
  </form>
}

function WorkspaceDashboard({ auth }: { auth: WorkspaceAuth }) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const offset = workspaceOffset(params)
  const query = useWorkspacePage(auth, offset)
  const last = query.data && !query.isFetching && !query.isError ? lastWorkspaceOffset(query.data.page.total) : offset
  const current = workspaceListPath(Math.min(offset, last))
  const raw = params.toString()
  if (current !== `${routes.workspaces}${raw ? `?${raw}` : ''}`) return <Navigate to={current} replace />
  return <div className="page workspace-page">
    <header className="page-heading"><div><h1>Your workspaces</h1><p>Open a workspace to view your access and its settings.</p></div></header>
    <div className="workspace-dashboard">
      <section className="panel workspace-panel" aria-label="Workspace list">
        {query.isError || query.isFetching || !query.data ? <WorkspaceFeedback key={query.errorUpdatedAt} error={query.error}
          loading={query.isFetching} retry={() => void query.refetch()} /> : query.data.page.total === 0
          ? <div className="workspace-status"><h2>No workspaces yet</h2><p>Create your first workspace to get started.</p></div>
          : <><WorkspaceLinks data={query.data.data} /><WorkspacePagination page={query.data.page}
            onPage={page => navigate(workspaceListPath(page))} /></>}
      </section>
      <section className="panel workspace-panel" aria-labelledby="create-heading">
        <h2 id="create-heading">Create a workspace</h2>
        <WorkspaceNameForm key={offset} auth={auth} refresh={() => query.refetch()} onSaved={workspace => navigate(workspacePath(workspace.id))} />
      </section>
    </div>
  </div>
}

export function WorkspacesPage() {
  const auth = useWorkspaceAuth()
  return auth && <WorkspaceDashboard key={auth.state.user.id} auth={auth} />
}

export type ScopeContext = {
  auth: WorkspaceAuth
  workspace: Workspace
  refresh: () => Promise<{ isError: boolean; data?: Workspace | null }>
  checking: boolean
}

function MissingWorkspace() {
  return <div className="page"><section className="panel workspace-panel">
    <h1>Workspace unavailable</h1><p>Check your access or choose a workspace from your list.</p>
    <Link className="button button-primary" to={routes.workspaces}>Back to workspaces</Link>
  </section></div>
}

function WorkspaceScope({ auth, id }: { auth: WorkspaceAuth; id: string }) {
  const client = useQueryClient()
  const query = useWorkspaceScope(auth, id)
  const { user } = auth.state
  useEffect(() => {
    return () => {
      // A replacement observer for the same key can mount during a StrictMode replay.
      queueMicrotask(() => {
        const prefix = queryKeys.workspace(user.id, id)
        if (client.getQueryCache().find({ queryKey: prefix, exact: true })?.getObserversCount()) return
        void client.cancelQueries({ queryKey: prefix })
        client.removeQueries({ queryKey: prefix })
      })
    }
  }, [client, id, user.id])
  useEffect(() => {
    if (query.isFetchedAfterMount && !query.isError && query.data === null) {
      client.removeQueries({ queryKey: queryKeys.workspace(user.id, id), exact: false,
        predicate: cached => cached.queryKey.length > 4 })
      client.removeQueries({ queryKey: queryKeys.workspaceLists(user.id), type: 'inactive' })
    }
  }, [client, id, query.data, query.isError, query.isFetchedAfterMount, user.id])
  if (!query.isFetchedAfterMount || query.isError || (query.isFetching && !query.data)) {
    return <div className="page"><section className="panel workspace-panel"><h1>Workspace access</h1>
      <WorkspaceFeedback key={query.errorUpdatedAt} error={query.error} loading={!query.isError || query.isFetching}
        retry={() => void query.refetch()} />
      <Link className="text-link" to={routes.workspaces}>Back to workspaces</Link>
    </section></div>
  }
  if (!query.data) return <MissingWorkspace />
  const workspace = query.data
  return <div className="page workspace-page">
    <header className="workspace-heading">
      <div><Link className="text-link" to={routes.workspaces}>Workspaces</Link><h1>{workspace.name}</h1><WorkspaceRole role={workspace.role} /></div>
      <WorkspacePicker auth={auth} id={id} />
    </header>
    <nav className="workspace-tabs" aria-label="Workspace navigation">
      <NavLink className="nav-link" to={workspacePath(id)} end>Summary</NavLink>
      <NavLink className="nav-link" to={knowledgeBasesPath(id)}>Knowledge bases</NavLink>
      {workspace.role === 'admin' && <NavLink className="nav-link" to={workspacePath(id, true)}>Settings</NavLink>}
    </nav>
    <Outlet context={{ auth, workspace, refresh: query.refetch, checking: query.isFetching } satisfies ScopeContext} />
  </div>
}

export function WorkspaceRoute() {
  const auth = useWorkspaceAuth()
  const { w } = useParams()
  const id = w?.toLowerCase() ?? ''
  return auth && <WorkspaceScope key={`${auth.state.user.id}/${id}`} auth={auth} id={id} />
}

export function WorkspaceSummary() {
  const { workspace } = useOutletContext<ScopeContext>()
  return <section className="panel workspace-panel"><h2>Workspace summary</h2>
    <dl className="workspace-details"><dt>Your role</dt><dd>{roles[workspace.role]}</dd>
      <dt>Created</dt><dd><time dateTime={workspace.created_at}>{new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(new Date(workspace.created_at))}</time></dd>
    </dl>
  </section>
}

export function WorkspaceSettings() {
  const { auth, workspace, refresh, checking } = useOutletContext<ScopeContext>()
  const client = useQueryClient()
  const [renamed, setRenamed] = useState('')
  const { user } = auth.state
  if (workspace.role !== 'admin') return <section className="panel workspace-panel"><h2>Settings unavailable</h2>
    <p>Only workspace administrators can change settings.</p>
    <Link className="text-link" to={workspacePath(workspace.id)}>Back to workspace summary</Link>
  </section>
  return <div className="workspace-admin">
  <section className="panel workspace-panel workspace-settings"><h2>Workspace settings</h2>
    {renamed && <p className="auth-feedback" role="status">{renamed}</p>}
    <WorkspaceNameForm auth={auth} workspace={workspace} refresh={refresh} onSaved={saved => {
      client.setQueryData(queryKeys.workspace(user.id, workspace.id), saved)
      client.setQueriesData<WorkspacePage>({ queryKey: queryKeys.workspaceLists(user.id) }, page => page && ({
        ...page, data: page.data.map(row => row.id === saved.id ? { ...row, name: saved.name } : row),
      }))
      setRenamed('Workspace name updated.')
      void client.invalidateQueries({ queryKey: queryKeys.workspaceLists(user.id) })
      void refresh()
    }} />
  </section>
  <WorkspaceMembers auth={auth} workspace={workspace} refreshScope={refresh} checkingScope={checking} />
  </div>
}
