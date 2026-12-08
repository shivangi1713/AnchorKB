import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { ApiError } from '../api/client'
import { authFormError, safeReturnPath, validateCredentials } from '../app/authForm'
import { useAuth } from '../app/AuthProvider'
import { routes } from '../app/routes'

type FormMode = 'register' | 'login'

export function AuthStatus() {
  const { session, state } = useAuth()
  if (state.kind === 'restore-error' || state.kind === 'logout-error') {
    const logout = state.kind === 'logout-error'
    const title = logout ? 'Sign-out could not be confirmed' : 'Session check unavailable'
    const retry = logout ? session?.logout : session?.restore
    return (
      <section className="panel auth-panel" aria-labelledby="auth-status-heading">
        <div role="alert">
          <h1 id="auth-status-heading">{title}</h1>
          <p>{logout
            ? 'Your account is hidden. Retry sign-out to confirm the server session has ended.'
            : 'Your account is hidden while AnchorKB cannot verify the session.'}</p>
        </div>
        <button className="button button-primary" type="button" onClick={() => void retry?.()}>
          {logout ? 'Retry sign-out' : 'Retry session check'}
        </button>
      </section>
    )
  }
  const title = state.kind === 'signing-out' ? 'Signing out…' : 'Checking your session…'
  return <section className="panel auth-panel"><h1 role="status">{title}</h1></section>
}

export function RequireAuth() {
  const { state } = useAuth()
  const { pathname, search } = useLocation()
  if (state.kind === 'authenticated') return <Outlet />
  if (state.kind === 'signed-out') return <Navigate to={routes.login} state={{ returnTo: `${pathname}${search}` }} replace />
  return <div className="page"><AuthStatus /></div>
}

export function AuthPage({ mode }: { mode: FormMode }) {
  const { state } = useAuth()
  const location = useLocation()
  const destination = safeReturnPath(location.state?.returnTo) ?? routes.workspaces
  if (state.kind === 'authenticated') return <Navigate to={destination} replace />
  return (
    <div className="page">
      {state.kind === 'signed-out' || state.kind === 'signing-in' || state.kind === 'registering'
        ? <CredentialsForm key={mode} mode={mode} destination={destination} />
        : <AuthStatus />}
    </div>
  )
}

function CredentialsForm({ mode, destination }: { mode: FormMode; destination: string }) {
  const { session, state } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const registering = mode === 'register'
  const [email, setEmail] = useState('')
  const [errors, setErrors] = useState<ReturnType<typeof validateCredentials>>({})
  const [message, setMessage] = useState('')
  const [retrySeconds, setRetrySeconds] = useState(0)
  const emailInput = useRef<HTMLInputElement>(null)
  const passwordInput = useRef<HTMLInputElement>(null)
  const active = useRef(true)
  const submitting = useRef(false)
  const pending = state.kind === 'signing-in' || state.kind === 'registering'
  const title = registering ? 'Create your account' : 'Sign in to AnchorKB'

  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])

  useEffect(() => {
    if (retrySeconds <= 0) return
    const timer = window.setTimeout(() => setRetrySeconds(remaining => Math.max(0, remaining - 1)), 1_000)
    return () => window.clearTimeout(timer)
  }, [retrySeconds])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!session || submitting.current || pending || retrySeconds > 0) return
    const passwordField = passwordInput.current
    if (!passwordField) return
    const password = passwordField.value
    const validation = validateCredentials(email, password)
    setErrors(validation)
    setMessage('')
    if (validation.email || validation.password) {
      const invalidField = validation.email ? emailInput.current : passwordField
      invalidField?.focus()
      return
    }

    submitting.current = true
    passwordField.value = ''
    try {
      const user = await session.authenticate(mode, { email: email.trim(), password })
      if (user && registering && active.current) {
        navigate(routes.login, { state: { registered: true, returnTo: destination }, replace: true })
      }
    } catch (error) {
      if (!active.current) return
      if (registering && error instanceof ApiError && error.status === 409) {
        setErrors({ email: authFormError(mode, error) })
        emailInput.current?.focus()
      } else {
        setMessage(authFormError(mode, error))
      }
      if (error instanceof ApiError && error.status === 429 && error.retryAfter) {
        setRetrySeconds(error.retryAfter)
      }
    } finally {
      submitting.current = false
    }
  }

  return (
    <section className="panel auth-panel" aria-labelledby="credentials-heading">
      <header>
        <h1 id="credentials-heading">{title}</h1>
        <p>{registering ? 'Use your email address to get started.' : 'Enter your email and password to access your account.'}</p>
      </header>
      {!registering && location.state?.registered === true && <p className="auth-feedback" role="status">Account created. You can now sign in.</p>}
      <form noValidate aria-busy={pending} onSubmit={event => void submit(event)}>
        {(message || errors.email || errors.password) && (
          <p className="auth-feedback auth-error" role="alert">{message || 'Check the highlighted fields and try again.'}</p>
        )}
        <div className="auth-field">
          <label htmlFor="auth-email">Email address</label>
          <input id="auth-email" name="email" type="email" autoComplete="email" required ref={emailInput}
            value={email} onChange={event => { setEmail(event.target.value); setErrors(previous => ({ ...previous, email: undefined })) }}
            readOnly={pending} aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'auth-email-error' : undefined} />
          {errors.email && <p id="auth-email-error" className="field-error">{errors.email}</p>}
        </div>
        <div className="auth-field">
          <label htmlFor="auth-password">Password</label>
          <input id="auth-password" name="password" type="password" required ref={passwordInput}
            autoComplete={registering ? 'new-password' : 'current-password'} readOnly={pending}
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? 'auth-password-error' : registering ? 'auth-password-help' : undefined}
            onChange={() => setErrors(previous => ({ ...previous, password: undefined }))} />
          {errors.password
            ? <p id="auth-password-error" className="field-error">{errors.password}</p>
            : registering && <p id="auth-password-help">Use 12 to 128 characters.</p>}
        </div>
        <button className="button button-primary" type="submit" disabled={pending || retrySeconds > 0}>
          {pending ? (registering ? 'Creating account…' : 'Signing in…') : registering ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <p>{registering ? 'Already registered? ' : 'Need an account? '}
        <Link className="text-link" to={registering ? routes.login : routes.register} state={{ returnTo: destination }}>
          {registering ? 'Sign in' : 'Create an account'}
        </Link>
      </p>
    </section>
  )
}

export function AccountPage() {
  const { session, state } = useAuth()
  if (state.kind !== 'authenticated') return null
  const joined = new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(new Date(state.user.created_at))
  return (
    <div className="page">
      <section className="panel auth-panel account-panel" aria-labelledby="account-heading">
        <h1 id="account-heading">Your account</h1>
        <dl>
          <dt>Email address</dt><dd>{state.user.email}</dd>
          <dt>Account created</dt><dd><time dateTime={state.user.created_at}>{joined}</time></dd>
        </dl>
        <button className="button button-secondary" type="button" onClick={() => void session?.logout()}>Sign out</button>
      </section>
    </div>
  )
}
