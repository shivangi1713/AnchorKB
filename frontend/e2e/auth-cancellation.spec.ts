import { expect, test } from '@playwright/test'
import { admin, authForm, credentials, holdResponse, login, manager, me, member, noPersistentSecrets, observe, origin } from './support'

test('cancel a delayed login, revoke the cookie and sign in as a different identity', async ({ page, context }) => {
  for (const email of [admin, manager, member]) {
    await page.goto('/register')
    const register = await authForm(page, 'register')
    await credentials(register.form, email)
    expect((await observe(page, 'POST', '/api/v1/auth/register', () => register.submit.click())).status()).toBe(201)
    await expect(page.getByRole('status')).toContainText('Account created')
  }
  await page.goto('/account')
  const signIn = await authForm(page, 'login')
  await credentials(signIn.form, admin)
  const delayed = await holdResponse(page, 'POST', '/api/v1/auth/login')
  try {
    await signIn.submit.click()
    expect(await delayed.start).toBe(200)
    await page.getByRole('button', { name: 'Cancel sign-in' }).click()
    await expect(page.getByRole('status')).toContainText('Signing out…')
  } finally { delayed.unblock() }
  await delayed.done
  await expect(page.getByRole('heading', { name: 'Sign in to AnchorKB' })).toBeVisible()
  expect((await context.request.get(me)).status()).toBe(401)
  await page.unrouteAll({ behavior: 'wait' })
  await login(page, manager, '/account')
  await expect(page.getByText(manager, { exact: true })).toBeVisible()
  await expect(page.getByText(admin, { exact: true })).toHaveCount(0)
  await noPersistentSecrets(page, context)
  expect((await observe(page, 'POST', '/api/v1/auth/logout', () => page.getByRole('main').getByRole('button', { name: 'Sign out' }).click())).status()).toBe(204)
  await expect(page).toHaveURL(origin + '/login')
})
