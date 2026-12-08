import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { ApiError } from '../../api/client'
import { validAccountEmail } from '../../app/authForm'
import { queryKeys } from '../../app/query'
import { MEMBER_PAGE_SIZE, memberOffset, memberSettingsPath, routes, workspacePath } from '../../app/routes'
import { changeMember, clearMemberPages, memberFailure, memberRole, memberRoles, readMembers, selfAccessChange, startMemberWrite } from './memberAdmin'
import type { Member, MemberChange, MemberRole } from './memberAdmin'
import { lastWorkspaceOffset } from './workspaceData'
import type { Workspace } from './workspaceData'
import { protectedWorkspaceRead } from './workspaceQueries'
import type { WorkspaceAuth } from './workspaceQueries'

function RoleOptions() {
  return Object.entries(memberRoles).map(([role, label]) => <option key={role} value={role}>{label}</option>)
}

type ConfirmedChange = Exclude<MemberChange, { kind: 'add' }>

function MemberRow({ member, disabled, confirm }: {
  member: Member; disabled: boolean; confirm: (change: ConfirmedChange) => void
}) {
  const [role, setRole] = useState(member.role)
  return <tr>
    <th scope="row" className="member-email">{member.email}</th>
    <td><span className="status-badge">{memberRoles[member.role]}</span></td>
    <td className="member-row-actions">
      <select aria-label={'New role for ' + member.email} value={role} disabled={disabled} onChange={event => {
        if (memberRole(event.target.value)) setRole(event.target.value)
      }}><RoleOptions /></select>
      <button className="button button-secondary" type="button" disabled={disabled || role === member.role}
        aria-label={'Review role change for ' + member.email}
        onClick={() => confirm({ kind: 'role', member, role })}>Change role</button>
      <button className="button button-secondary member-remove" type="button" disabled={disabled}
        aria-label={'Remove ' + member.email}
        onClick={() => confirm({ kind: 'remove', member })}>Remove</button>
    </td>
  </tr>
}

function MemberConfirmation({ change, dismiss, submit }: {
  change: ConfirmedChange; dismiss: () => void; submit: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current
    const trigger = document.activeElement
    element?.showModal()
    cancel.current?.focus()
    return () => {
      element?.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
      else document.getElementById('members-heading')?.focus()
    }
  }, [])
  const removing = change.kind === 'remove'
  return <dialog ref={dialog} className="panel member-dialog" aria-labelledby="member-confirm-title" aria-describedby="member-confirm-text"
    onCancel={event => { event.preventDefault(); dismiss() }}>
    <h3 id="member-confirm-title">{removing ? 'Remove workspace member?' : 'Change workspace role?'}</h3>
    <p id="member-confirm-text" className="member-email">{removing
      ? 'Removing ' + change.member.email + ' revokes their access and deletes their conversations in this workspace.'
      : 'Change the role of ' + change.member.email + ' to ' + memberRoles[change.role] + '?'}</p>
    <div className="workspace-actions">
      <button ref={cancel} className="button button-secondary" type="button" onClick={dismiss}>Cancel</button>
      <button className={'button ' + (removing ? 'button-danger' : 'button-primary')} type="button" onClick={submit}>
        {removing ? 'Remove member' : 'Confirm role change'}
      </button>
    </div>
  </dialog>
}

export function WorkspaceMembers({ auth, workspace, refreshScope, checkingScope }: {
  auth: WorkspaceAuth; workspace: Workspace; checkingScope?: boolean
  refreshScope: () => Promise<{ isError: boolean; data?: Workspace | null }>
}) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const offset = memberOffset(params)
  const { user, signal } = auth.state
  const id = workspace.id
  const prefix = queryKeys.workspaceResource(user.id, id, 'members')
  const scopeKey = queryKeys.workspace(user.id, id)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<MemberRole>('member')
  const [invalid, setInvalid] = useState(false)
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>()
  const [confirmation, setConfirmation] = useState<ConfirmedChange>()
  const [pending, setPending] = useState(false)
  const [checking, setChecking] = useState(false)
  const [refreshRequired, setRefreshRequired] = useState(false)
  const [retryUntil, setRetryUntil] = useState(0)
  const [releasedRead, setReleasedRead] = useState<ApiError>()
  const active = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const handledDenial = useRef<unknown>(undefined)
  const page = useQuery({
    queryKey: queryKeys.workspacePage(user.id, id, 'members', offset, MEMBER_PAGE_SIZE),
    queryFn: ({ signal: querySignal }) => protectedWorkspaceRead(auth, querySignal, request => readMembers(id, offset, request)),
    enabled: !checking && !checkingScope && workspace.role === 'admin',
    staleTime: 0,
    refetchOnMount: 'always',
  })
  const denial = page.error instanceof ApiError && [403, 404].includes(page.error.status ?? 0) ? page.error : undefined
  const limitedRead = page.error instanceof ApiError && page.error.status === 429 && page.error.retryAfter ? page.error : undefined
  const visible = page.isSuccess && !page.isFetching && !checkingScope && !checking
  const total = visible ? page.data?.page.total : undefined
  const last = total === undefined || page.isFetching ? offset : lastWorkspaceOffset(total)
  const canonical = memberSettingsPath(id, Math.min(offset, last))

  useLayoutEffect(() => {
    active.current = true
    return () => {
      active.current = false
      queueMicrotask(() => {
        const queries = client.getQueryCache().findAll({ queryKey: queryKeys.workspaceResource(user.id, id, 'members') })
        if (queries.some(query => query.getObserversCount() > 0)) return
        clearMemberPages(client, user.id, id)
      })
    }
  }, [client, id, user.id])
  useEffect(() => {
    const search = params.toString()
    const path = workspacePath(id, true) + (search ? '?' + search : '')
    if (path !== canonical) void navigate(canonical, { replace: true })
  }, [canonical, id, navigate, params])
  useEffect(() => {
    if (!denial || handledDenial.current === denial) return
    handledDenial.current = denial
    // Keep the failed page's error for explicit retry if E05 still says admin.
    client.removeQueries({ queryKey: queryKeys.workspaceResource(user.id, id, 'members'), type: 'inactive' })
    void refreshScope()
  }, [client, denial, id, refreshScope, user.id])
  useEffect(() => {
    if (limitedRead && limitedRead.retryAfter) {
      const timer = window.setTimeout(() => setReleasedRead(limitedRead), limitedRead.retryAfter * 1_000)
      return () => window.clearTimeout(timer)
    }
  }, [limitedRead])
  useEffect(() => {
    if (!retryUntil) return
    const timer = window.setTimeout(() => setRetryUntil(0), Math.max(0, retryUntil - Date.now()))
    return () => window.clearTimeout(timer)
  }, [retryUntil])

  async function submit(change: MemberChange) {
    if (checking || checkingScope || denial || retryUntil || refreshRequired) return
    const csrf = auth.session.getCsrfToken(signal)
    if (!csrf) return
    const finish = startMemberWrite(signal, id)
    if (!finish) {
      setFeedback({ error: true, text: 'A membership change is still in progress.' })
      return
    }
    setFeedback(undefined)
    setPending(true)
    setConfirmation(undefined)
    const navigationKey = window.history.state?.key
    try {
      const result = await changeMember(id, change, csrf, signal)
      if (signal.aborted) return
      const self = selfAccessChange(change, user.id)
      if (self) {
        const current = active.current
        clearMemberPages(client, user.id, id)
        client.removeQueries({ queryKey: queryKeys.workspaceLists(user.id), type: 'inactive' })
        void client.invalidateQueries({ queryKey: queryKeys.workspaceLists(user.id), refetchType: 'none' })
        void client.cancelQueries({ queryKey: scopeKey, exact: true })
        client.setQueryData<Workspace | null>(scopeKey, self === 'removed' || !result ? null : { ...workspace, role: result.role })
        if (current && self === 'removed') void navigate(routes.workspaces, { replace: true })
        if (self === 'removed' || !current) {
          void client.invalidateQueries({ queryKey: scopeKey, exact: true })
        } else {
          const verified = await refreshScope()
          // The settings child may already have unmounted after the cache update.
          if (!signal.aborted && !verified.isError && verified.data && window.history.state?.key === navigationKey
            && window.location.pathname.toLowerCase() === workspacePath(id, true)) {
            void navigate(workspacePath(id), { replace: true })
          }
        }
        return
      }
      void client.invalidateQueries({ queryKey: prefix })
      if (!active.current) return
      setFeedback({ error: false, text: change.kind === 'add' ? 'Member added.' : change.kind === 'role' ? 'Member role updated.' : 'Member removed.' })
      if (change.kind === 'add') {
        setEmail('')
        void navigate(memberSettingsPath(id, 0), { replace: true })
      }
      document.getElementById('members-heading')?.focus()
    } catch (error) {
      if (signal.aborted) return
      const status = error instanceof ApiError ? error.status : null
      if (status === 401) {
        auth.session.expire(signal)
        return
      }
      if (status === 403 || status === 404) {
        if (!active.current) {
          clearMemberPages(client, user.id, id)
          void client.resetQueries({ queryKey: scopeKey, exact: true })
          return
        }
        setChecking(true)
        clearMemberPages(client, user.id, id)
        const verified = await refreshScope()
        if (signal.aborted || !active.current || verified.isError || verified.data?.role !== 'admin') return
        setChecking(false)
      }
      if (status === 409 || status === 404 || !status || status >= 500) {
        void client.invalidateQueries({ queryKey: prefix, refetchType: !status || status >= 500 ? 'none' : 'active' })
      }
      if (!active.current) return
      setFeedback({ error: true, text: memberFailure(error, change) })
      if (status === 422 && change.kind === 'add') {
        setInvalid(true)
        input.current?.focus()
      }
      if (!status || status >= 500) setRefreshRequired(true)
      if (status === 429 && error instanceof ApiError && error.retryAfter) setRetryUntil(Date.now() + error.retryAfter * 1_000)
    } finally {
      finish()
      if (active.current && !signal.aborted) setPending(false)
    }
  }

  function enroll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!validAccountEmail(email)) {
      setInvalid(true)
      input.current?.focus()
      return
    }
    void submit({ kind: 'add', email: email.trim(), role })
  }

  const disabled = pending || checking || checkingScope || Boolean(denial) || Boolean(retryUntil) || refreshRequired
  return <section className="panel workspace-panel members-panel" aria-labelledby="members-heading">
    <h2 id="members-heading" tabIndex={-1}>Members</h2>
    {checking || checkingScope ? <p role="status">Checking workspace access…</p> : <>
      <form className="member-enroll" noValidate onSubmit={enroll} aria-busy={pending}>
        <div className="auth-field">
          <label htmlFor="member-email">Registered account email</label>
          <input id="member-email" type="email" ref={input} value={email} required readOnly={disabled}
            aria-invalid={invalid} aria-describedby={invalid ? 'member-email-error' : undefined}
            onChange={event => { setEmail(event.target.value); setInvalid(false) }} />
          {invalid && <p id="member-email-error" role="alert" className="field-error">Enter a valid email address.</p>}
        </div>
        <div className="auth-field"><label htmlFor="member-role">Role</label>
          <select id="member-role" value={role} disabled={disabled} onChange={event => {
            if (memberRole(event.target.value)) setRole(event.target.value)
          }}><RoleOptions /></select>
        </div>
        <button className="button button-primary" type="submit" disabled={disabled}>Add member</button>
      </form>
      {feedback && <p className={'auth-feedback' + (feedback.error ? ' auth-error' : '')}
        role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
      {refreshRequired && <button className="button button-secondary" type="button" onClick={() => {
        void page.refetch().then(result => { if (!result.isError && active.current) setRefreshRequired(false) })
      }}>Refresh members</button>}
      {page.isError ? <div className="workspace-status">
        <p className="auth-feedback auth-error" role="alert">{memberFailure(page.error)}</p>
        <button className="button button-secondary" type="button" disabled={page.isFetching || Boolean(limitedRead && limitedRead !== releasedRead)}
          onClick={() => void page.refetch()}>Retry members</button>
      </div> : !visible || !page.data || offset > last ? <p role="status">Loading members…</p>
        : page.data.data.length === 0 ? <p>No members to display.</p>
          : <>
            <table className="members-table" aria-label="Workspace members" role="table">
              <thead role="rowgroup"><tr role="row"><th scope="col">Account email</th><th scope="col">Role</th><th scope="col">Actions</th></tr></thead>
              <tbody role="rowgroup">{page.data.data.map(member => <MemberRow key={member.user_id + '/' + member.role}
                member={member} disabled={disabled} confirm={setConfirmation} />)}</tbody>
            </table>
            <nav className="workspace-pagination" aria-label="Member pages">
              <p role="status">Showing {offset + 1}–{offset + page.data.data.length} of {page.data.page.total}</p>
              <div><button className="button button-secondary" type="button" disabled={!offset}
                onClick={() => void navigate(memberSettingsPath(id, Math.max(0, offset - MEMBER_PAGE_SIZE)))}>Previous members</button>
              <button className="button button-secondary" type="button" disabled={offset + page.data.data.length >= page.data.page.total}
                onClick={() => void navigate(memberSettingsPath(id, offset + MEMBER_PAGE_SIZE))}>Next members</button></div>
            </nav>
          </>}
      {confirmation && !disabled && <MemberConfirmation change={confirmation} dismiss={() => setConfirmation(undefined)}
        submit={() => void submit(confirmation)} />}
    </>}
  </section>
}
