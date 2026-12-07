import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { authFormError, safeReturnPath, validateCredentials } from './authForm'

describe('auth form rules', () => {
  it('matches the backend password bounds in Unicode code points and allows whitespace', () => {
    const email = ' person@example.com '
    expect(validateCredentials(email, 'x'.repeat(11)).password).toBeTruthy()
    expect(validateCredentials(email, ' 1234567890 ')).toEqual({})
    expect(validateCredentials(email, '😀'.repeat(128))).toEqual({})
    expect(validateCredentials(email, '😀'.repeat(129)).password).toBeTruthy()
    expect(validateCredentials('bad', 'x'.repeat(12)).email).toBeTruthy()
  })

  it.each(['/account', '//other.test', 'https://other.test', '/%61ccount', '/account?value=1', '/w/unknown', null])(
    'allows only the account route (%s)', target => {
      expect(safeReturnPath(target)).toBe(target === '/account' ? target : undefined)
    },
  )

  it('uses safe messages for validation, duplicates, unsuccessful login, and service failures', () => {
    const error = (status: number) => new ApiError('Internal details', status, undefined, 12)
    expect(authFormError('register', error(409))).toMatch(/already exists/)
    expect(authFormError('register', error(422))).toMatch(/Check your/)
    expect(authFormError('login', error(401))).toMatch(/incorrect/)
    expect(authFormError('login', error(429))).toMatch(/12 seconds/)
    expect(authFormError('login', error(503))).toMatch(/temporarily unavailable/)
    expect(authFormError('login', new Error('Internal details'))).not.toContain('Internal details')
  })
})
