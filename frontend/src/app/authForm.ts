import { ApiError } from '../api/client'
import { knowledgeBasesPath, memberOffset, memberSettingsPath, routes, workspaceIdPattern, workspacePath } from './routes'
import { workspaceListPath, workspaceOffset } from '../features/workspaces/workspaceData'

export function validAccountEmail(email: string) {
  const trimmed = email.trim()
  return /^[^\s@]+@[^\s@]+$/u.test(trimmed) && [...trimmed].length <= 320
}

export function validateCredentials(email: string, password: string) {
  const errors: { email?: string; password?: string } = {}
  // The server owns email syntax and normalization, including international addresses.
  if (!validAccountEmail(email)) {
    errors.email = 'Enter a valid email address.'
  }
  const length = [...password].length
  if (length < 12 || length > 128) errors.password = 'Use 12 to 128 characters.'
  return errors
}

export function safeReturnPath(target: unknown) {
  if (target === routes.account) return routes.account
  if (typeof target !== 'string') return undefined
  if (target === routes.workspaces || /^\/workspaces\?offset=\d+$/.test(target)) {
    return workspaceListPath(workspaceOffset(new URLSearchParams(target.split('?')[1])))
  }
  const knowledgeBases = /^\/w\/([^/?#]+)\/kbs(?:\?offset=(\d+))?$/.exec(target)
  if (knowledgeBases && workspaceIdPattern.test(knowledgeBases[1])) {
    return knowledgeBasesPath(knowledgeBases[1].toLowerCase(), workspaceOffset(new URLSearchParams(target.split('?')[1])))
  }
  const workspace = /^\/w\/([^/?#]+)(\/settings)?(?:\?membersOffset=(\d+))?$/.exec(target)
  if (workspace && workspaceIdPattern.test(workspace[1])) {
    const id = workspace[1].toLowerCase()
    if (workspace[3] !== undefined) return workspace[2] ? memberSettingsPath(id, memberOffset(new URLSearchParams('membersOffset=' + workspace[3]))) : undefined
    return workspacePath(id, Boolean(workspace[2]))
  }
}

export function authFormError(mode: 'register' | 'login', error: unknown) {
  if (!(error instanceof ApiError)) return 'Authentication is temporarily unavailable. Try again.'
  switch (error.status) {
    case 401: return 'Email or password is incorrect.'
    case 403: return mode === 'register'
      ? 'Registration is unavailable from this page. Contact your administrator if you need access.'
      : 'Sign-in is unavailable from this page.'
    case 409: return 'An account already exists for this email.'
    case 422: return 'Check your email and password and try again.'
    case 429: return error.retryAfter
      ? `Too many attempts. Try again in ${error.retryAfter} seconds.`
      : 'Too many attempts. Try again later.'
    case 503: return 'Authentication is temporarily unavailable. Try again.'
    default: return 'The request could not be completed. Try again.'
  }
}
