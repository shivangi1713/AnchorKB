import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../App'
import { ApiError } from '../api/client'
import type { AuthState } from './authSession'

const { auth } = vi.hoisted(() => ({ auth: { state: { kind: 'restoring' } as AuthState } }))
vi.mock('./AuthProvider', () => ({ useAuth: () => auth }))

function render(path: string, state: AuthState) {
  auth.state = state
  return renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>)
}

describe('authentication routes and navigation', () => {
  it('keeps account details behind the session check', () => {
    const html = render('/account', { kind: 'restoring' })
    expect(html).toContain('Checking your session')
    expect(html).toContain('role="status"')
    expect(html).not.toContain('Your account')
  })

  it('offers sign-in or registration and keeps a signed-out account route private', () => {
    const html = render('/account', { kind: 'signed-out' })
    expect(html).toContain('href="/login"')
    expect(html).toContain('href="/register"')
    expect(html).not.toContain('Your account')
  })

  it.each([['/register', 'new-password'], ['/login', 'current-password']])(
    'renders accessible fields and password manager hints at %s', (path, hint) => {
      const html = render(path, { kind: 'signed-out' })
      expect(html).toContain('for="auth-email"')
      expect(html).toContain('for="auth-password"')
      expect(html).toContain('autoComplete="email"')
      expect(html).toContain(`autoComplete="${hint}"`)
    },
  )

  it('renders the authenticated account and swaps the public auth links', () => {
    const html = render('/account', {
      kind: 'authenticated',
      user: { id: 'f9dbd104-2a32-4470-986b-06cbe4935d1e', email: 'fixture@example.net', created_at: '2026-01-01T00:00:00Z' },
      signal: new AbortController().signal,
    })
    expect(html).toContain('fixture@example.net')
    expect(html).toContain('Sign out')
    expect(html).toContain('href="/account"')
    expect(html).not.toMatch(/href="\/(?:login|register)"/)
  })

  it.each([['restore-error', 'Retry session check'], ['logout-error', 'Retry sign-out']] as const)(
    'announces %s and offers recovery while hiding account details', (kind, action) => {
      const html = render('/account', { kind, error: new ApiError('Unavailable', 503) })
      expect(html).toContain('role="alert"')
      expect(html).toContain(action)
      expect(html).not.toContain('Account created')
    },
  )
})
