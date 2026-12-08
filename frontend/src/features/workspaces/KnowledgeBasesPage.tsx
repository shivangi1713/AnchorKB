import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, useOutletContext, useSearchParams } from 'react-router'
import { ApiError } from '../../api/client'
import { queryKeys } from '../../app/query'
import { knowledgeBasesPath } from '../../app/routes'
import {
  beginKnowledgeBaseWrite, canManageKnowledgeBases, changeKnowledgeBase, knowledgeBaseError, listKnowledgeBases,
} from './knowledgeBases'
import type { KnowledgeBase, KnowledgeBaseChange, KnowledgeBasePage } from './knowledgeBases'
import { lastWorkspaceOffset, WORKSPACE_PAGE_SIZE, workspaceName, workspaceOffset } from './workspaceData'
import { protectedWorkspaceRead } from './workspaceQueries'
import type { ScopeContext } from './WorkspacePages'

type Editor = { kind: 'create' } | { kind: 'rename' | 'delete'; row: KnowledgeBase }

function KnowledgeBaseEditor({ editor, busy, error, close, submit }: {
  editor: Editor
  busy: boolean
  error: string
  close: () => void
  submit: (change: KnowledgeBaseChange) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const initial = useRef<HTMLInputElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const [invalid, setInvalid] = useState(false)
  useLayoutEffect(() => {
    const element = dialog.current
    const trigger = document.activeElement
    element?.showModal()
    const firstControl = initial.current ?? cancel.current
    firstControl?.focus()
    return () => {
      element?.close()
      if (trigger instanceof HTMLElement && trigger.isConnected && !trigger.matches(':disabled')) trigger.focus()
      else document.getElementById('knowledge-bases-heading')?.focus()
    }
  }, [])

  const removing = editor.kind === 'delete'
  const title = editor.kind === 'create' ? 'Create knowledge base' : removing ? 'Delete knowledge base?' : 'Rename knowledge base'

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (editor.kind === 'delete') {
      submit({ kind: 'delete', id: editor.row.id })
      return
    }
    const name = workspaceName(initial.current?.value ?? '')
    setInvalid(!name)
    if (!name) {
      initial.current?.focus()
      return
    }
    submit(editor.kind === 'create' ? { kind: 'create', name } : { kind: 'rename', id: editor.row.id, name })
  }

  return <dialog ref={dialog} className="panel member-dialog" aria-labelledby="kb-dialog-title"
    aria-describedby={removing ? 'kb-delete-description' : undefined}
    onCancel={event => { event.preventDefault(); close() }}>
    <h3 id="kb-dialog-title">{title}</h3>
    <form className="workspace-form" noValidate onSubmit={save} aria-busy={busy}>
      {removing ? <p id="kb-delete-description" className="kb-name">
        Delete <strong>{editor.row.name}</strong>? Only empty knowledge bases can be deleted.
      </p> : <div className="auth-field">
        <label htmlFor="kb-name">Knowledge base name</label>
        <input id="kb-name" ref={initial} required defaultValue={editor.kind === 'rename' ? editor.row.name : ''}
          readOnly={busy} aria-invalid={invalid} aria-describedby={invalid ? 'kb-name-error' : 'kb-name-help'}
          onChange={() => setInvalid(false)} />
        {invalid ? <p id="kb-name-error" className="field-error" role="alert">Enter a name with 2 to 100 characters.</p>
          : <p id="kb-name-help">Use 2 to 100 characters.</p>}
      </div>}
      {error && <p className="auth-feedback auth-error" role="alert">{error}</p>}
      <div className="workspace-actions">
        <button ref={cancel} className="button button-secondary" type="button" onClick={close}>Cancel</button>
        <button className={'button ' + (removing ? 'button-danger' : 'button-primary')} type="submit" disabled={busy}>
          {busy ? 'Please wait…' : editor.kind === 'create' ? 'Create' : removing ? 'Delete knowledge base' : 'Save name'}
        </button>
      </div>
    </form>
  </dialog>
}

export function KnowledgeBasesPage() {
  const { auth, workspace, refresh, checking } = useOutletContext<ScopeContext>()
  const client = useQueryClient()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { user, signal } = auth.state
  const id = workspace.id
  const offset = workspaceOffset(params)
  const prefix = queryKeys.workspaceResource(user.id, id, 'kbs')
  const scopeKey = queryKeys.workspace(user.id, id)
  const [editor, setEditor] = useState<Editor>()
  const [previousRole, setPreviousRole] = useState(workspace.role)
  const [feedback, setFeedback] = useState('')
  const [writeError, setWriteError] = useState('')
  const [pending, setPending] = useState(false)
  const [rechecking, setRechecking] = useState(false)
  const [refreshRequired, setRefreshRequired] = useState(false)
  const [retryUntil, setRetryUntil] = useState(0)
  const [releasedRead, setReleasedRead] = useState<ApiError>()
  const visibleView = useRef(false)
  const handledDenial = useRef<unknown>(undefined)
  const page = useQuery({
    queryKey: queryKeys.workspacePage(user.id, id, 'kbs', offset, WORKSPACE_PAGE_SIZE),
    queryFn: ({ signal: querySignal }) => protectedWorkspaceRead(auth, querySignal, request => listKnowledgeBases(id, offset, request)),
    enabled: !checking && !rechecking,
    staleTime: 0,
    refetchOnMount: 'always',
  })
  const denied = page.error instanceof ApiError && (page.error.status === 403 || page.error.status === 404) ? page.error : undefined
  const limited = page.error instanceof ApiError && page.error.status === 429 && page.error.retryAfter ? page.error : undefined
  const canWrite = canManageKnowledgeBases(workspace.role) && !checking && !rechecking && !denied
  const displayed = page.isSuccess && !checking && !rechecking ? page.data : undefined
  const total = displayed?.page.total ?? 0
  const last = displayed && !page.isFetching ? lastWorkspaceOffset(total) : offset
  const canonical = knowledgeBasesPath(id, Math.min(offset, last))
  if (previousRole !== workspace.role) {
    setPreviousRole(workspace.role)
    if (!canManageKnowledgeBases(workspace.role)) {
      setEditor(undefined)
      setWriteError('')
    }
  }

  useLayoutEffect(() => {
    visibleView.current = true
    return () => {
      visibleView.current = false
      queueMicrotask(() => {
        const filter = { queryKey: queryKeys.workspaceResource(user.id, id, 'kbs') }
        if (client.getQueryCache().findAll(filter).some(query => query.getObserversCount() > 0)) return
        void client.cancelQueries(filter)
        client.removeQueries(filter)
      })
    }
  }, [client, id, user.id])
  useEffect(() => {
    const search = params.toString()
    if (knowledgeBasesPath(id) + (search ? '?' + search : '') !== canonical) {
      void navigate(canonical, { replace: true })
    }
  }, [canonical, id, navigate, params])
  useEffect(() => {
    if (!denied || handledDenial.current === denied) return
    handledDenial.current = denied
    client.removeQueries({ queryKey: queryKeys.workspaceResource(user.id, id, 'kbs'), type: 'inactive' })
    void refresh()
  }, [client, denied, id, refresh, user.id])
  useEffect(() => {
    const delay = limited?.retryAfter
    if (!limited || !delay) return
    const timer = window.setTimeout(() => setReleasedRead(limited), delay * 1_000)
    return () => window.clearTimeout(timer)
  }, [limited])
  useEffect(() => {
    if (!retryUntil) return
    const timer = window.setTimeout(() => setRetryUntil(0), Math.max(0, retryUntil - Date.now()))
    return () => window.clearTimeout(timer)
  }, [retryUntil])

  function open(next: Editor) {
    setFeedback('')
    setWriteError('')
    setEditor(next)
  }

  async function submit(change: KnowledgeBaseChange) {
    if (!canWrite || refreshRequired || retryUntil) return
    const csrf = auth.session.getCsrfToken(signal)
    if (!csrf) return
    const finish = beginKnowledgeBaseWrite(signal, id)
    if (!finish) {
      setWriteError('A knowledge-base change is already in progress.')
      return
    }
    setPending(true)
    setWriteError('')
    try {
      const row = await changeKnowledgeBase(id, change, csrf, signal)
      if (signal.aborted) return
      if (visibleView.current) {
        if (row && change.kind === 'rename') {
          client.setQueriesData<KnowledgeBasePage>({ queryKey: prefix }, cached => cached && ({
            ...cached, data: cached.data.map(item => item.id === row.id ? row : item),
          }))
        }
        setEditor(undefined)
        setFeedback(change.kind === 'create' ? 'Knowledge base created.'
          : change.kind === 'rename' ? 'Knowledge base renamed.' : 'Knowledge base deleted.')
        if (change.kind === 'create') void navigate(knowledgeBasesPath(id), { replace: true })
      }
      void client.invalidateQueries({ queryKey: prefix })
    } catch (error) {
      if (signal.aborted) return
      const status = error instanceof ApiError ? error.status : null
      if (status === 401) {
        auth.session.expire(signal)
        return
      }
      if (status === 403 || status === 404) {
        if (visibleView.current) {
          setRechecking(true)
          setEditor(undefined)
          await client.cancelQueries({ queryKey: prefix })
          const verified = await refresh()
          if (!visibleView.current || signal.aborted || verified.isError || !verified.data) return
          setRechecking(false)
          setFeedback(knowledgeBaseError(error, change.kind))
          void client.invalidateQueries({ queryKey: prefix })
        } else {
          void client.invalidateQueries({ queryKey: prefix, refetchType: 'none' })
          void client.resetQueries({ queryKey: scopeKey, exact: true })
        }
        return
      }
      if (!status || status >= 500) {
        void client.invalidateQueries({ queryKey: prefix, refetchType: 'none' })
        if (visibleView.current) {
          setEditor(undefined)
          setRefreshRequired(true)
        }
      }
      if (!visibleView.current) return
      if (status === 429 && error instanceof ApiError && error.retryAfter) setRetryUntil(Date.now() + error.retryAfter * 1_000)
      setWriteError(knowledgeBaseError(error, change.kind))
    } finally {
      finish()
      if (visibleView.current && !signal.aborted) setPending(false)
    }
  }

  const waiting = pending || refreshRequired || retryUntil > 0
  const first = displayed && offset <= last ? displayed.data : undefined
  const canShowEditor = editor && canWrite
  return <section className="panel workspace-panel kb-panel" aria-labelledby="knowledge-bases-heading">
    <header className="page-heading">
      <div><h2 id="knowledge-bases-heading" tabIndex={-1}>Knowledge bases</h2></div>
      {canWrite && <button className="button button-primary" type="button" disabled={waiting}
        onClick={() => open({ kind: 'create' })}>Create knowledge base</button>}
    </header>
    {feedback && <p className="auth-feedback" role="status">{feedback}</p>}
    {refreshRequired && <div className="workspace-status">
      <p role="alert">{writeError}</p>
      <button type="button" className="button button-secondary" disabled={page.isFetching || checking || rechecking}
        onClick={() => { void page.refetch().then(result => { if (!result.isError && visibleView.current) setRefreshRequired(false) }) }}>
        Refresh knowledge bases
      </button>
    </div>}
    {checking || rechecking ? <p role="status">Checking workspace access…</p>
      : page.isError ? <div className="workspace-status">
        <p role="alert" className="auth-feedback auth-error">{knowledgeBaseError(page.error)}</p>
        <button className="button button-secondary" type="button" disabled={page.isFetching || Boolean(limited && limited !== releasedRead)}
          onClick={() => void page.refetch()}>Retry knowledge bases</button>
      </div> : !first ? <p role="status">Loading knowledge bases…</p>
        : first.length === 0 ? <p>No knowledge bases yet.</p>
          : <>
            <table className="members-table kb-table" aria-label="Knowledge bases" role="table">
              <thead role="rowgroup"><tr><th scope="col">Name</th><th scope="col">Created</th>{canWrite && <th scope="col">Actions</th>}</tr></thead>
              <tbody role="rowgroup">{first.map(row => <tr key={row.id}>
                <th scope="row" className="kb-name">{row.name}</th>
                <td><time dateTime={row.created_at}>{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(row.created_at))}</time></td>
                {canWrite && <td className="member-row-actions">
                  <button className="button button-secondary" type="button" disabled={waiting} aria-label={'Rename ' + row.name}
                    onClick={() => open({ kind: 'rename', row })}>Rename</button>
                  <button className="button button-secondary member-remove" type="button" disabled={waiting} aria-label={'Delete ' + row.name}
                    onClick={() => open({ kind: 'delete', row })}>Delete</button>
                </td>}
              </tr>)}</tbody>
            </table>
            <nav className="workspace-pagination" aria-label="Knowledge base pages">
              <p role="status">Showing {offset + 1}–{offset + first.length} of {total}</p>
              <div>
                <button className="button button-secondary" type="button" disabled={!offset}
                  onClick={() => void navigate(knowledgeBasesPath(id, Math.max(0, offset - WORKSPACE_PAGE_SIZE)))}>Previous</button>
                <button className="button button-secondary" type="button" disabled={offset + first.length >= total}
                  onClick={() => void navigate(knowledgeBasesPath(id, offset + WORKSPACE_PAGE_SIZE))}>Next</button>
              </div>
            </nav>
          </>}
    {canShowEditor && <KnowledgeBaseEditor editor={editor} busy={waiting} error={writeError} close={() => setEditor(undefined)}
      submit={change => void submit(change)} />}
  </section>
}
