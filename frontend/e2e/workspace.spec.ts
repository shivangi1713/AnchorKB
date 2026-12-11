import { expect, test } from '@playwright/test'
import type { Browser, BrowserContext, Locator, Page, Route } from '@playwright/test'
import { accessibility, admin, csrfWrite, fixture, holdResponse, keyboardFocus, login, manager, member, me, noHorizontalScroll, noPersistentSecrets, observe, origin, password, workspaces } from './support'

const primary = 'Northstar Operations'
const secondary = `Field services ${'long-workspace-name-'.repeat(4)}`
const longKb = `Reference ${'long-knowledge-base-name-'.repeat(3)}`

async function createWorkspace(page: Page, name: string) {
  await page.getByLabel('Workspace name').fill(name)
  const response = await observe(page, 'POST', workspaces, () => page.getByRole('button', { name: 'Create workspace' }).click())
  expect(response.status()).toBe(201)
  const { data } = await response.json()
  expect(data.role).toBe('admin')
  await expect(page.getByRole('heading', { name })).toBeVisible()
  return data.id as string
}

function workspaceTab(page: Page, name: 'Summary' | 'Settings') {
  return page.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name, exact: true })
}

async function switchToPrimary(page: Page, name = primary) {
  await page.getByRole('button', { name: 'Switch workspace' }).click()
  await page.getByRole('link', { name: new RegExp(name) }).click()
}

async function switchToPrimarySettings(page: Page, name = primary) {
  await switchToPrimary(page, name)
  await workspaceTab(page, 'Settings').click()
}

async function workspaceTitleContrast(link: Locator): Promise<number> {
  return link.evaluate(element => {
    const title = element.querySelector('span')!
    const luminance = (color: string) => {
      const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color)
      if (!rgb) throw new Error(`Expected an opaque sRGB color, received ${color}`)
      const [r, g, b] = rgb.slice(1).map(channel => {
        const value = Number(channel) / 255
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const text = luminance(getComputedStyle(title).color)
    const background = luminance(getComputedStyle(element).backgroundColor)
    return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05)
  })
}

async function enroll(page: Page, id: string, email: string, role: string, status = 201) {
  await page.getByLabel('Registered account email').fill(email)
  await page.getByLabel('Role', { exact: true }).selectOption(role)
  const response = await observe(page, 'POST', `${workspaces}/${id}/members`, () => page.getByRole('button', { name: 'Add member' }).click())
  expect(response.status()).toBe(status)
  return (await response.json()).data
}

function memberRow(page: Page, email: string) {
  return page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: email, exact: true }) })
}

async function confirmRoleChange(page: Page, email: string, role: 'admin' | 'manager' | 'member') {
  const title = { admin: 'Administrator', manager: 'Manager', member: 'Member' }[role]
  const row = memberRow(page, email)
  await row.getByLabel(`New role for ${email}`).selectOption(role)
  const change = row.getByRole('button', { name: `Change role for ${email}`, exact: true })
  await expect(change).toBeEnabled()
  await change.click()
  const dialog = page.getByRole('dialog', { name: 'Change workspace role?' })
  await expect(dialog).toContainText(`Change the role of ${email} to ${title}?`)
  const confirm = dialog.getByRole('button', { name: 'Confirm role change', exact: true })
  await expect(confirm).toBeEnabled()
  return confirm
}

async function submitRole(page: Page, email: string, role: 'admin' | 'manager' | 'member') {
  await (await confirmRoleChange(page, email, role)).click()
}

async function submitRemoval(page: Page, email: string) {
  await page.getByRole('button', { name: `Remove ${email}`, exact: true }).click()
  await page.getByRole('button', { name: 'Remove member', exact: true }).click()
}

async function submitKb(page: Page, name: string) {
  await page.getByRole('button', { name: 'Create knowledge base', exact: true }).click()
  await page.getByLabel('Knowledge base name').fill(name)
  await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click()
}

async function renameKb(page: Page, before: string, after: string) {
  await page.getByRole('button', { name: `Rename ${before}`, exact: true }).click()
  await page.getByLabel('Knowledge base name').fill(after)
  await page.getByRole('button', { name: 'Save name' }).click()
}

async function deleteKb(page: Page, name: string) {
  await page.getByRole('button', { name: `Delete ${name}`, exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete knowledge base', exact: true }).click()
}

async function workspaceFixture(browser: Browser, page: Page, use: (data: {
  first: string; second: string; a: string; b: string; apiA: string; members: string; kbs: string; adminId?: string
  managerContext: BrowserContext; memberContext: BrowserContext; managerPage: Page; memberPage: Page
}) => Promise<void>, seedScopes = false) {
  await fixture('seed-accounts', { emails: [admin, manager, member], password })
  const managerContext = await browser.newContext({ baseURL: origin })
  const memberContext = await browser.newContext({ baseURL: origin })
  try {
    const managerPage = await managerContext.newPage()
    const memberPage = await memberContext.newPage()
    const seeded = seedScopes ? await fixture<{ primary: string; secondary: string; adminId: string }>(
      'membership-scopes', { primary, secondary, admin, member },
    ) : undefined
    let first: string
    let second: string
    if (seeded) {
      first = seeded.primary
      second = seeded.secondary
      await login(page, admin, `/w/${first}/settings`)
    } else {
      await login(page, admin)
      first = await createWorkspace(page, primary)
      await page.getByRole('main').getByRole('link', { name: 'Workspaces', exact: true }).click()
      second = await createWorkspace(page, secondary)
    }
    const a = `/w/${first}`
    const b = `/w/${second}`
    if (!seeded) {
      await login(managerPage, manager)
      await login(memberPage, member)
    }
    const apiA = `${workspaces}/${first}`
    await use({ first, second, a, b, apiA, adminId: seeded?.adminId, members: `${apiA}/members`, kbs: `${apiA}/kbs`,
      managerContext, memberContext, managerPage, memberPage })
  } finally {
    await managerContext.close()
    await memberContext.close()
  }
}

test('E05–E07 workspace switching, delayed rename and external membership changes', async ({ browser, page }) => {
  await workspaceFixture(browser, page, async ({ first, a, b, apiA, second, members, managerContext, managerPage, memberContext, memberPage }) => {
    await memberPage.goto(b + '/kbs')
    await expect(memberPage.getByRole('heading', { name: 'Workspace unavailable' })).toBeVisible()
    expect((await memberContext.request.get(`${workspaces}/${second}/kbs`)).status()).toBe(404)
    await switchToPrimary(page)
    await expect(page.getByRole('heading', { name: primary })).toBeVisible()
    await accessibility(page, 'workspace dashboard')
    const switcher = page.getByRole('button', { name: 'Switch workspace' })
    const panel = page.getByRole('region', { name: 'Available workspaces' })
    const firstPickerPage = (url: URL) => url.pathname === workspaces
      && url.searchParams.get('offset') === '0' && url.searchParams.get('limit') === '25'
    const waitForPickerRead = () => page.waitForResponse(response => response.request().method() === 'GET'
      && firstPickerPage(new URL(response.url())))
    const unavailable = (route: Route) => route.fulfill({ status: 503 })
    // A canceled read can consume an interception during StrictMode's remount.
    await page.route(firstPickerPage, unavailable)
    try {
      const [failure] = await Promise.all([waitForPickerRead(), switcher.click()])
      expect(failure.status()).toBe(503)
      await expect(panel.getByRole('alert')).toContainText('Workspaces could not be loaded.')
    } finally {
      await page.unroute(firstPickerPage, unavailable)
    }
    const retry = panel.getByRole('button', { name: 'Retry' })
    const [recovered] = await Promise.all([waitForPickerRead(), retry.press('Enter')])
    expect(recovered.status()).toBe(200)
    const destination = panel.getByRole('link', { name: new RegExp(secondary) })
    await expect(destination).toBeVisible()
    await expect(panel).toBeFocused()
    await accessibility(page, 'workspace switcher')
    const firstLink = panel.getByRole('link').first()
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await noHorizontalScroll(page)
      await switcher.hover()
      await switcher.focus()
      const resting = await workspaceTitleContrast(firstLink)
      await firstLink.hover()
      const hover = await workspaceTitleContrast(firstLink)
      await switcher.hover()
      await page.keyboard.press('Tab')
      await expect(firstLink).toBeFocused()
      await keyboardFocus(page)
      const focus = await workspaceTitleContrast(firstLink)
      expect(Math.min(resting, hover, focus), `Workspace title contrast at ${width}px`).toBeGreaterThanOrEqual(4.5)
      console.log(`Workspace title contrast at ${width}px (rest, hover, focus): ${[resting, hover, focus].map(ratio => ratio.toFixed(2)).join(', ')}`)
    }
    await page.keyboard.press('Escape')
    await expect(panel).toBeHidden()
    await expect(switcher).toBeFocused()
    await switcher.click()
    await destination.click()
    await expect(page).toHaveURL(origin + b)

    await switchToPrimarySettings(page)
    const renamed = 'Northstar Research'
    await expect(page.getByRole('heading', { name: primary })).toBeVisible()
    const managerRow = await enroll(page, first, manager, 'manager')
    expect((await csrfWrite(managerContext, 'PATCH', apiA, { name: 'Unauthorized name' })).status()).toBe(403)
    await page.getByLabel('Workspace name').fill(renamed)
    const renameGate = await holdResponse(page, 'PATCH', apiA)
    try {
      await page.getByRole('button', { name: 'Save name' }).click()
      expect(await renameGate.start).toBe(200)
      await page.getByRole('button', { name: 'Switch workspace' }).click()
      await page.getByRole('link', { name: new RegExp(secondary) }).click()
      await expect(page.getByRole('heading', { name: secondary })).toBeVisible()
    } finally { renameGate.unblock() }
    await renameGate.done
    await expect(page.getByText('Workspace name updated.')).toHaveCount(0)
    await page.unrouteAll({ behavior: 'wait' })
    await switchToPrimarySettings(page, renamed)
    await expect(page.getByRole('heading', { name: renamed })).toBeVisible()

    const rolePath = `${members}/${managerRow.user_id}`
    expect((await observe(page, 'PATCH', rolePath, () => submitRole(page, manager, 'admin'))).status()).toBe(200)
    await managerPage.goto(a + '/settings')
    await expect(managerPage.getByRole('heading', { name: 'Members' })).toBeVisible()
    await expect(managerPage.getByText(admin, { exact: true })).toBeVisible()
    expect((await observe(page, 'PATCH', rolePath, () => submitRole(page, manager, 'manager'))).status()).toBe(200)
    await expect(memberRow(page, manager).locator('.status-badge')).toHaveText('Manager')
    await managerPage.reload()
    await expect(managerPage.getByRole('heading', { name: 'Settings unavailable' })).toBeVisible()
    await expect(managerPage.getByText(admin, { exact: true })).toHaveCount(0)

    const promote = await confirmRoleChange(page, manager, 'admin')
    expect((await observe(page, 'PATCH', rolePath, () => promote.click())).status()).toBe(200)
    await managerPage.reload()
    await expect(managerPage.getByRole('heading', { name: 'Members' })).toBeVisible()
    expect((await observe(managerPage, 'DELETE', rolePath, () => submitRemoval(managerPage, manager))).status()).toBe(204)
    await expect(managerPage).toHaveURL(origin + '/workspaces')
    await expect(managerPage.getByText(admin, { exact: true })).toHaveCount(0)
    expect((await managerContext.request.get(me)).status()).toBe(200)
  })
})

test('E08–E11 administer memberships and isolate access changes', async ({ browser, page }) => {
  await workspaceFixture(browser, page, async ({ first, second, a, b, members, adminId, managerContext, memberContext, managerPage, memberPage }) => {
    await expect(page.getByRole('heading', { name: 'Members' })).toBeVisible()
    await expect(page.getByRole('button', { name: `Change role for ${admin}`, exact: true })).toBeVisible()
    await accessibility(page, 'workspace settings and membership')
    const updatePath = (userId: string) => `${members}/${userId}`
    if (!adminId) throw new Error('Expected the disposable administrator fixture ID')
    expect((await observe(page, 'PATCH', updatePath(adminId), () => submitRole(page, admin, 'member'))).status()).toBe(409)
    await expect(page.getByRole('alert')).toContainText(/admin/i)
    expect((await observe(page, 'DELETE', updatePath(adminId), () => submitRemoval(page, admin))).status()).toBe(409)
    await expect(page.getByRole('alert')).toContainText(/admin/i)
    const managerRow = await enroll(page, first, manager.toUpperCase(), 'manager')
    expect(managerRow.role).toBe('manager')
    await enroll(page, first, manager, 'member', 409)
    await expect(page.getByRole('alert')).toContainText('already a member')
    await enroll(page, first, 'missing-browser-account@northstar.example', 'member', 404)
    await expect(page.getByRole('alert')).toContainText('No registered account')
    const enrolledMember = await enroll(page, first, member, 'member')
    expect(enrolledMember.role).toBe('member')
    await expect(page.getByRole('row', { name: new RegExp(member) })).toBeVisible()
    for (const email of [admin, manager, member]) {
      const row = memberRow(page, email)
      const button = row.getByRole('button', { name: `Change role for ${email}`, exact: true })
      await expect(button).toHaveText('Change role')
    }
    await login(managerPage, manager, a + '/settings')
    await expect(managerPage.getByRole('heading', { name: 'Settings unavailable' })).toBeVisible()
    await expect(managerPage.getByText(member, { exact: true })).toHaveCount(0)
    expect((await managerContext.request.get(members)).status()).toBe(403)
    await workspaceTab(page, 'Summary').click()
    await expect(page.getByRole('heading', { name: primary })).toBeVisible()
    const memberRead = await holdResponse(page, 'GET', members)
    try {
      await page.getByRole('link', { name: 'Settings', exact: true }).click()
      expect(await memberRead.start).toBe(200)
      await page.getByRole('button', { name: 'Switch workspace' }).click()
      await page.getByRole('link', { name: new RegExp(secondary) }).click()
    } finally { memberRead.unblock() }
    await memberRead.done
    await expect(page).toHaveURL(origin + b)
    await expect(page.getByText(member, { exact: true })).toHaveCount(0)
    await page.unrouteAll({ behavior: 'wait' })
    await switchToPrimarySettings(page)

    await page.getByRole('button', { name: `Remove ${member}` }).click()
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Remove member' })).toBeFocused()
    await keyboardFocus(page)
    await accessibility(page, 'member removal confirmation')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: `Remove ${member}` })).toBeFocused()
    const roleGate = await holdResponse(page, 'PATCH', updatePath(managerRow.user_id))
    try {
      await submitRole(page, manager, 'admin')
      expect(await roleGate.start).toBe(200)
      await page.getByRole('button', { name: 'Switch workspace' }).click()
      await page.getByRole('link', { name: new RegExp(secondary) }).click()
      await expect(page).toHaveURL(origin + b)
    } finally { roleGate.unblock() }
    await roleGate.done
    await expect(page.getByText('Member role updated.')).toHaveCount(0)
    await page.unrouteAll({ behavior: 'wait' })
    await switchToPrimarySettings(page)
    await managerPage.goto(a + '/settings')
    await expect(managerPage.getByRole('heading', { name: 'Members' })).toBeVisible()
    expect((await observe(managerPage, 'PATCH', updatePath(managerRow.user_id), () => submitRole(managerPage, manager, 'manager'))).status()).toBe(200)
    await expect(managerPage).toHaveURL(origin + a)
    await expect(managerPage.getByRole('link', { name: 'Settings', exact: true })).toHaveCount(0)
    await expect(managerPage.getByText(member, { exact: true })).toHaveCount(0)

    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 })
      await expect(page.getByRole('row', { name: new RegExp(member) })).toBeVisible()
      await noHorizontalScroll(page)
      const trigger = page.getByRole('button', { name: 'Switch workspace' })
      await trigger.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('link', { name: new RegExp(secondary) })).toBeVisible()
      await noHorizontalScroll(page)
      await page.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
    }
    await page.setViewportSize({ width: 1280, height: 900 })
    const conversations = await fixture<Record<string, string>>('seed-conversations', { workspaces: [first, second], email: member })
    await login(memberPage, member, a)
    await expect(memberPage.getByRole('heading', { name: primary })).toBeVisible()
    const removalGate = await holdResponse(page, 'DELETE', updatePath(enrolledMember.user_id))
    try {
      await submitRemoval(page, member)
      expect(await removalGate.start).toBe(204)
      const [picker] = await Promise.all([
        page.waitForResponse(response => {
          const url = new URL(response.url())
          return response.request().method() === 'GET' && url.pathname === workspaces &&
            url.searchParams.get('limit') === '25' && url.searchParams.get('offset') === '0'
        }),
        page.getByRole('button', { name: 'Switch workspace' }).click(),
      ])
      expect(picker.status(), 'Workspace picker list while removal response is held').toBe(200)
      await page.getByRole('link', { name: new RegExp(secondary) }).click()
      await expect(page).toHaveURL(origin + b)
    } finally { removalGate.unblock() }
    await removalGate.done
    await expect(page.getByText('Member removed.')).toHaveCount(0)
    await page.unrouteAll({ behavior: 'wait' })
    await memberPage.reload()
    await expect(memberPage.getByRole('heading', { name: 'Workspace unavailable' })).toBeVisible()
    expect((await memberContext.request.get(me)).status()).toBe(200)
    expect(await fixture('conversation-exists', { conversation: conversations[first] })).toBe(false)
    expect(await fixture('conversation-exists', { conversation: conversations[second] })).toBe(true)
    await memberPage.goto(b)
    await expect(memberPage.getByRole('heading', { name: secondary })).toBeVisible()
  }, true)
})

test('E12–E15 authorize knowledge bases and isolate delayed responses', async ({ browser, page, context }) => {
  await workspaceFixture(browser, page, async ({ first, a, b, kbs, managerPage, memberContext, memberPage }) => {
    await switchToPrimarySettings(page)
    await enroll(page, first, manager, 'manager')
    await enroll(page, first, member, 'member')
    await page.getByRole('link', { name: 'Knowledge bases', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Knowledge bases' })).toBeVisible()
    await accessibility(page, 'knowledge-base page')
    await page.getByRole('button', { name: 'Create knowledge base' }).click()
    await expect(page.getByLabel('Knowledge base name')).toBeFocused()
    await accessibility(page, 'knowledge-base creation dialog')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Create knowledge base' })).toBeFocused()
    const response = await observe(page, 'POST', kbs, () => submitKb(page, longKb))
    expect(response.status()).toBe(201)
    const kb = (await response.json()).data.id as string
    await managerPage.goto(a + '/kbs')
    await memberPage.goto(a + '/kbs')
    await expect(managerPage.getByText(longKb, { exact: true })).toBeVisible()
    await expect(memberPage.getByText(longKb, { exact: true })).toBeVisible()
    await expect(memberPage.getByRole('button', { name: 'Create knowledge base' })).toHaveCount(0)
    expect((await csrfWrite(memberContext, 'POST', kbs, { name: 'Unauthorized KB' })).status()).toBe(403)
    expect((await observe(managerPage, 'POST', kbs, () => submitKb(managerPage, longKb.toUpperCase()))).status()).toBe(409)
    await expect(managerPage.getByRole('alert')).toBeVisible()
    await accessibility(managerPage, 'duplicate knowledge-base validation')
    await managerPage.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
    const emptyResponse = await observe(managerPage, 'POST', kbs, () => submitKb(managerPage, 'Temporary empty catalog'))
    expect(emptyResponse.status()).toBe(201)
    const empty = (await emptyResponse.json()).data as { id: string; name: string }
    expect((await observe(managerPage, 'PATCH', `${kbs}/${kb}`, () => renameKb(managerPage, longKb, 'TEMPORARY EMPTY CATALOG'))).status()).toBe(409)
    await expect(managerPage.getByRole('dialog').getByRole('alert')).toContainText('already exists')
    await managerPage.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
    const newName = `Updated ${longKb}`
    const renamedKb = await observe(managerPage, 'PATCH', `${kbs}/${kb}`, () => renameKb(managerPage, longKb, newName))
    expect(renamedKb.status()).toBe(200)
    expect((await renamedKb.json()).data.id).toBe(kb)
    await page.reload()
    const finalName = `Admin ${longKb}`
    expect((await observe(page, 'PATCH', `${kbs}/${kb}`, () => renameKb(page, newName, finalName))).status()).toBe(200)
    const document = await fixture<string>('seed-document', { workspace: first, kb, email: admin })
    expect((await observe(page, 'DELETE', `${kbs}/${kb}`, () => deleteKb(page, finalName))).status()).toBe(409)
    await expect(page.getByRole('alert')).toBeVisible()
    expect(await fixture('document-exists', { document, kb })).toBe(true)
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
    expect((await observe(page, 'DELETE', `${kbs}/${empty.id}`, () => deleteKb(page, empty.name))).status()).toBe(204)
    await expect(page.getByText(empty.name, { exact: true })).toHaveCount(0)

    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 })
      await expect(page.getByText(finalName, { exact: true })).toBeVisible()
      await noHorizontalScroll(page)
      await page.getByRole('button', { name: `Delete ${finalName}` }).click()
      await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused()
      await noHorizontalScroll(page)
      await accessibility(page, `long-name deletion dialog at ${width}px`)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('button', { name: `Delete ${finalName}` })).toBeFocused()
    }
    await page.setViewportSize({ width: 1280, height: 900 })

    const kbGate = await holdResponse(page, 'PATCH', `${kbs}/${kb}`)
    const delayedName = 'Delayed research catalog'
    try {
      await renameKb(page, finalName, delayedName)
      expect(await kbGate.start).toBe(200)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await page.getByRole('button', { name: 'Switch workspace' }).click()
      await page.getByRole('link', { name: new RegExp(secondary) }).click()
      await expect(page).toHaveURL(origin + b)
      await page.getByRole('link', { name: 'Knowledge bases' }).click()
      await expect(page).toHaveURL(origin + b + '/kbs')
    } finally { kbGate.unblock() }
    await kbGate.done
    await expect(page).toHaveURL(origin + b + '/kbs')
    await expect(page.getByText(delayedName, { exact: true })).toHaveCount(0)
    await page.unrouteAll({ behavior: 'wait' })
    await page.goto(a + '/kbs')
    await expect(page.getByText(delayedName, { exact: true })).toBeVisible()

    await noPersistentSecrets(page, context)
  })
})

test('E05 E08 E12 E15 verify delayed read isolation, scope, totals and pagination recovery', async ({ browser, page }) => {
  await workspaceFixture(browser, page, async ({ first, second, a, b, kbs }) => {
    await switchToPrimary(page)
    await expect(page.getByRole('heading', { name: primary })).toBeVisible()
    await fixture('page-data', { workspace: first, email: admin, other_workspace: second, other_email: manager })
    const readGate = await holdResponse(page, 'GET', kbs)
    try {
      await page.getByRole('link', { name: 'Knowledge bases' }).click()
      expect(await readGate.start).toBe(200)
      await page.getByRole('button', { name: 'Switch workspace' }).click()
      const panel = page.getByRole('region', { name: 'Available workspaces' })
      const pages = panel.getByRole('navigation', { name: 'Workspace pages' })
      const next = pages.getByRole('button', { name: 'Next', exact: true })
      await next.press('Enter')
      await expect(pages.getByRole('status')).toContainText('26–28 of 28')
      await expect(panel).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(panel.getByRole('link').first()).toBeFocused()
      await panel.getByRole('link', { name: new RegExp(secondary) }).click()
      await page.getByRole('link', { name: 'Knowledge bases' }).click()
      await expect(page).toHaveURL(origin + b + '/kbs')
      await expect(page.getByText('Separate paging catalog', { exact: true })).toBeVisible()
    } finally { readGate.unblock() }
    await readGate.done
    await expect(page).toHaveURL(origin + b + '/kbs')
    await expect(page.getByText('Separate paging catalog', { exact: true })).toBeVisible()
    await expect(page.getByText(/^Paging knowledge base /)).toHaveCount(0)
    await page.unrouteAll({ behavior: 'wait' })

    await page.goto('/workspaces')
    const workspacePages = page.getByRole('navigation', { name: 'Workspace pages' })
    await expect(workspacePages.getByRole('status')).toContainText(/of 28/)
    await accessibility(page, 'workspace picker with pagination')
    const firstPage = await page.getByRole('region', { name: 'Workspace list' }).getByRole('link').allTextContents()
    await page.getByRole('button', { name: 'Next', exact: true }).click()
    await expect(workspacePages.getByRole('status')).toContainText(/26–28 of 28/)
    const laterPageNames = await page.getByRole('region', { name: 'Workspace list' }).getByRole('link').allTextContents()
    expect(new Set([...firstPage, ...laterPageNames]).size).toBe(28)
    const laterPage = page.getByRole('region', { name: 'Workspace list' }).getByRole('link').first()
    const laterPath = await laterPage.getAttribute('href')
    await laterPage.click()
    await expect(page).toHaveURL(origin + laterPath)
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Workspace summary' })).toBeVisible()
    await page.goto(a + '/settings')
    await page.getByRole('button', { name: 'Next members' }).click()
    await expect(page).toHaveURL(/membersOffset=25$/)
    await expect(page.getByText(/26–27 of 27/)).toBeVisible()
    await page.goto(a + '/kbs')
    await page.getByRole('button', { name: 'Next', exact: true }).click()
    await expect(page).toHaveURL(/offset=25$/)
    const kbPages = page.getByRole('navigation', { name: 'Knowledge base pages' })
    await expect(kbPages.getByRole('status')).toContainText('26–26 of 26')
    const lastKb = (await (await page.request.get(`${kbs}?offset=25&limit=25`)).json()).data[0] as { id: string; name: string }
    expect((await observe(page, 'DELETE', `${kbs}/${lastKb.id}`, () => deleteKb(page, lastKb.name))).status()).toBe(204)
    await expect(page).toHaveURL(origin + a + '/kbs')
    await expect(kbPages.getByRole('status')).toContainText('1–25 of 25')
  })
})
