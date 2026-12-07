import { ApiError } from '../api/client'
import { routes } from './routes'

export function validateCredentials(email: string, password: string) {
  const errors: { email?: string; password?: string } = {}
  // The server owns email syntax and normalization, including international addresses.
  if (!/^[^\s@]+@[^\s@]+$/u.test(email.trim()) || [...email.trim()].length > 320) {
    errors.email = 'Enter a valid email address.'
  }
  const length = [...password].length
  if (length < 12 || length > 128) errors.password = 'Use 12 to 128 characters.'
  return errors
}

export function safeReturnPath(target: unknown) {
  return target === routes.account ? routes.account : undefined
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
