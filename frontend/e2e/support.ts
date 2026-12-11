import AxeBuilder from '@axe-core/playwright'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { expect } from '@playwright/test'
import type { BrowserContext, Locator, Page, Request, Response } from '@playwright/test'

export const origin = process.env.ANCHORKB_BROWSER_URL!
export const password = randomBytes(24).toString('hex')
export const admin = 'browser-admin@northstar.example'
export const manager = 'browser-manager@northstar.example'
export const member = `${'long-browser-member-'.repeat(3)}row@northstar.example`
export const workspaces = '/api/v1/workspaces'
export const me = '/api/v1/auth/me'

export function fixture<T>(operation: string, fields: Record<string, unknown>): Promise<T> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.ANCHORKB_BROWSER_PYTHON!, ['../scripts/verify_browser.py', '--fixture'], {
      stdio: ['pipe', 'pipe', 'ignore'],
      timeout: 15_000,
    })
    let output = ''
    child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString() })
    child.on('error', () => reject(new Error(`Could not start browser fixture ${operation}`)))
    child.stdin.on('error', () => reject(new Error(`Could not send browser fixture ${operation}`)))
    child.on('close', code => {
      if (code !== 0) reject(new Error(`Browser fixture ${operation} failed`))
      else {
        try { resolve(JSON.parse(output) as T) }
        catch { reject(new Error(`Browser fixture ${operation} returned invalid output`)) }
      }
    })
    child.stdin.end(JSON.stringify({ operation, ...fields }))
  })
}

export async function authForm(page: Page, mode: 'register' | 'login') {
  const title = mode === 'register' ? 'Create your account' : 'Sign in to AnchorKB'
  const label = mode === 'register' ? 'Create account' : 'Sign in'
  await expect(page).toHaveURL(origin + '/' + mode)
  const panel = page.getByRole('region', { name: title, exact: true })
  const form = panel.locator('form')
  const submit = form.getByRole('button', { name: label, exact: true })
  await expect(form).toHaveAttribute('aria-busy', 'false')
  await expect(submit).toBeEnabled()
  return { panel, form, submit }
}

export async function credentials(form: Locator, email: string, secret = password) {
  const emailField = form.getByLabel('Email address', { exact: true })
  const passwordField = form.getByLabel('Password', { exact: true })
  await expect(emailField).toBeEditable()
  await expect(passwordField).toBeEditable()
  await emailField.fill(email)
  // Avoid recording the password in a Playwright fill-action diagnostic.
  await passwordField.evaluate((field: HTMLInputElement, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }, secret)
  expect(await emailField.evaluate((field: HTMLInputElement, value) => field.value === value, email),
    'Email field contains the intended synthetic account').toBe(true)
  expect(await passwordField.evaluate((field: HTMLInputElement, value) => field.value === value, secret),
    'Password field contains the intended synthetic value').toBe(true)
}

export async function login(page: Page, email: string, destination = '/workspaces') {
  await page.goto(destination)
  const { form, submit } = await authForm(page, 'login')
  await credentials(form, email)
  const response = await observe(page, 'POST', '/api/v1/auth/login', () => submit.click())
  expect(response.status()).toBe(200)
  await expect(page).toHaveURL(origin + destination)
}

export async function observe(page: Page, method: string, path: string, action: () => Promise<unknown>): Promise<Response> {
  let dispatched = false
  let failed = false
  const matches = (item: Request) => new URL(item.url()).pathname === path && item.method() === method
  const onRequest = (item: Request) => { if (matches(item)) dispatched = true }
  const onFailure = (item: Request) => { if (matches(item)) failed = true }
  page.on('request', onRequest)
  page.on('requestfailed', onFailure)
  try {
    const response = page.waitForResponse(item => matches(item.request())).catch(() => {
      const state = failed ? 'request failed before a response' : dispatched ? 'request sent but no response observed' : 'request was not observed'
      throw new Error(`${method} ${path}: ${state}`)
    })
    const [result] = await Promise.all([response, action()])
    return result
  } finally {
    page.off('request', onRequest)
    page.off('requestfailed', onFailure)
  }
}

function safeAxeSelector(selector: unknown): string {
  if (typeof selector !== 'string') return '[nested target]'
  // Keep structural selectors useful without echoing attribute values or IDs.
  const structural = selector.replace(/\[[^\]]*\]/g, '[attribute]').replace(/#[^\s.:[>+~]+/g, '[id]')
  return /^[A-Za-z0-9_ .:[\]()>+~-]+$/.test(structural) ? structural : '[redacted target]'
}

export async function accessibility(page: Page, label: string) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  const summarize = ({ id, nodes }: (typeof result.violations)[number]) => ({
    id, targets: nodes.map(node => node.target.map(safeAxeSelector)),
  })
  if (result.incomplete.length) console.log(`Axe manual review ${label}: ${JSON.stringify(result.incomplete.map(summarize))}`)
  expect(result.violations.map(summarize), label).toEqual([])
  console.log(`Axe checked ${label} (${result.passes.length} rules passed)`)
}

export async function noPersistentSecrets(page: Page, context: BrowserContext) {
  const cookie = (await context.cookies()).find(item => item.name === 'anchorkb_session')
  expect(Boolean(cookie?.httpOnly && cookie.sameSite === 'Lax' && cookie.path === '/')).toBe(true)
  expect(await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    databases: (await indexedDB.databases()).length,
    caches: (await caches.keys()).length,
    readableSession: document.cookie.includes('anchorkb_session'),
  }))).toEqual({ local: 0, session: 0, databases: 0, caches: 0, readableSession: false })
}

export async function csrfWrite(context: BrowserContext, method: string, path: string, data?: object) {
  const response = await context.request.get(me)
  expect(response.status()).toBe(200)
  const { data: session } = await response.json()
  return context.request.fetch(path, {
    method, data, headers: { origin, 'x-csrf-token': session.csrf_token },
  })
}

export async function holdResponse(page: Page, method: string, path: string) {
  let unblock!: () => void
  let received!: (status: number) => void
  let finished!: () => void
  const start = new Promise<number>(resolve => { received = resolve })
  const release = new Promise<void>(resolve => { unblock = resolve })
  const done = new Promise<void>(resolve => { finished = resolve })
  let intercepted = false
  await page.route(url => url.pathname === path, async route => {
    if (route.request().method() !== method) return route.fallback()
    if (intercepted) return route.continue()
    intercepted = true
    try {
      const response = await route.fetch({ maxRetries: 0, timeout: 10_000 })
      received(response.status())
      await release
      await route.fulfill({ response })
    } catch {
      // A navigation or request abort can close the intercepted response.
      received(0)
    } finally { finished() }
  })
  return { start, unblock, done }
}

export async function noHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}

export async function keyboardFocus(page: Page) {
  expect(await page.evaluate(() => {
    const focused = document.activeElement
    if (!focused?.matches(':focus-visible')) return false
    const outline = getComputedStyle(focused)
    return outline.outlineStyle !== 'none' && Number.parseFloat(outline.outlineWidth) >= 2
  })).toBe(true)
}
