import { expect, test } from '@playwright/test'

test.describe('Authentication flow', () => {
  test('rejects logout without authentication and CSRF proof', async ({ request }) => {
    const response = await request.post('/api/v1/auth/logout')

    expect(response.status()).toBe(401)
  })

  test('unauthenticated users are redirected to login', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByTestId('login-view')).toBeVisible()
  })

  test('signing in with valid credentials reaches the dashboard', async ({ page }) => {
    await page.goto('/login')
    await page.getByTestId('login-username').fill('admin')
    await page.getByTestId('login-password').fill('admin')
    await page.getByTestId('login-submit').click()

    await expect(page).toHaveURL(/\/dashboard/)
    await expect(page.getByTestId('page-container')).toBeVisible()
    const csrfCookie = (await page.context().cookies()).find((cookie) => cookie.name === 'koi_csrf')
    expect(csrfCookie?.value).toBeTruthy()
  })

  test('duplicate form submissions emit only one login request', async ({ page }) => {
    let loginRequests = 0
    let releaseLogin: (() => void) | undefined
    let markLoginHeld: (() => void) | undefined
    const loginHeld = new Promise<void>((resolve) => (markLoginHeld = resolve))
    const releaseGate = new Promise<void>((resolve) => (releaseLogin = resolve))
    await page.route('**/api/v1/auth/login', async (route) => {
      loginRequests += 1
      const response = await route.fetch()
      markLoginHeld?.()
      await releaseGate
      await route.fulfill({ response })
    })

    await page.goto('/login')
    await page.getByTestId('login-username').fill('admin')
    await page.getByTestId('login-password').fill('admin')
    await page.getByTestId('login-submit').evaluate((element) => {
      const button = element as HTMLButtonElement
      button.click()
      button.click()
    })

    await loginHeld
    await page.waitForTimeout(150)
    expect(loginRequests).toBe(1)

    releaseLogin?.()
    await expect(page).toHaveURL(/\/dashboard/)
    await expect(page.getByTestId('page-container')).toBeVisible()
  })

  test('signing out sends the bearer and CSRF proof and returns to login', async ({ page }) => {
    await page.goto('/login')
    await page.getByTestId('login-username').fill('admin')
    await page.getByTestId('login-password').fill('admin')
    await page.getByTestId('login-submit').click()
    await expect(page).toHaveURL(/\/dashboard/)

    await page.getByTestId('user-menu').click()
    const logoutResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/v1/auth/logout'
    )
    await page.getByTestId('user-logout').click()

    expect((await logoutResponse).status()).toBe(200)
    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByTestId('login-view')).toBeVisible()
  })

  test('does not restore the session after remote logout fails', async ({ page }) => {
    await page.goto('/login')
    await page.getByTestId('login-username').fill('admin')
    await page.getByTestId('login-password').fill('admin')
    await page.getByTestId('login-submit').click()
    await expect(page).toHaveURL(/\/dashboard/)

    let refreshRequests = 0
    await page.route('**/api/v1/auth/refresh', async (route) => {
      refreshRequests += 1
      await route.continue()
    })
    await page.route('**/api/v1/auth/logout', async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'UNAVAILABLE',
          message: 'Logout service unavailable.',
          requestId: 'e2e-logout-failure',
          data: null
        })
      })
    })

    await page.getByTestId('user-menu').click()
    await page.getByTestId('user-logout').click()
    await expect(page).toHaveURL(/\/login/)

    const logoutIntentCookie = (await page.context().cookies()).find(
      (cookie) => cookie.name === 'koi_logout_intent'
    )
    expect(logoutIntentCookie?.value).toBe('1')
    expect(logoutIntentCookie?.expires ?? 0).toBeGreaterThan(Date.now() / 1000)
    await page.evaluate(() => localStorage.removeItem('app:auth:logout-intent'))
    await page.reload()

    await page.goto('/dashboard')

    await expect(page).toHaveURL(/\/login/)
    expect(refreshRequests).toBe(0)
  })

  test('synchronizes logout and revokes the rotated browser session', async ({
    context,
    page,
    request
  }) => {
    await page.goto('/login')
    await page.getByTestId('login-username').fill('admin')
    await page.getByTestId('login-password').fill('admin')
    await page.getByTestId('login-submit').click()
    await expect(page).toHaveURL(/\/dashboard/)

    let secondAccessToken: string | undefined
    const secondPage = await context.newPage()
    secondPage.on('request', (outgoingRequest) => {
      if (new URL(outgoingRequest.url()).pathname === '/api/v1/auth/me') {
        secondAccessToken = outgoingRequest.headers().authorization?.replace(/^Bearer\s+/i, '')
      }
    })
    await secondPage.goto('/dashboard')
    await expect(secondPage).toHaveURL(/\/dashboard/)
    await expect(secondPage.getByTestId('page-container')).toBeVisible()
    expect(secondAccessToken).toBeTruthy()
    const sessionCookies = await context.cookies()
    const refreshToken = sessionCookies.find((cookie) => cookie.name === 'koi_refresh')?.value
    const csrfToken = sessionCookies.find((cookie) => cookie.name === 'koi_csrf')?.value
    expect(refreshToken).toBeTruthy()
    expect(csrfToken).toBeTruthy()

    await page.getByTestId('user-menu').click()
    const logoutResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/v1/auth/logout'
    )
    await page.getByTestId('user-logout').click()

    expect((await logoutResponse).status()).toBe(200)
    await expect(secondPage).toHaveURL(/\/login/)
    await expect(secondPage.getByTestId('login-view')).toBeVisible()

    const oldAccessResponse = await request.get('/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${secondAccessToken}` }
    })
    const oldRefreshResponse = await request.post('/api/v1/auth/refresh', {
      headers: {
        Cookie: `koi_refresh=${refreshToken}; koi_csrf=${csrfToken}`,
        'X-CSRF-Token': csrfToken ?? ''
      }
    })
    expect(oldAccessResponse.status()).toBe(401)
    expect(oldRefreshResponse.status()).toBe(401)
    await secondPage.close()
  })

  test('waits for an older tab logout before establishing a new Cookie session', async ({
    context,
    page
  }) => {
    await page.goto('/login')
    await page.getByTestId('login-username').fill('admin')
    await page.getByTestId('login-password').fill('admin')
    await page.getByTestId('login-submit').click()
    await expect(page).toHaveURL(/\/dashboard/)

    const secondPage = await context.newPage()
    await secondPage.goto('/dashboard')
    await expect(secondPage).toHaveURL(/\/dashboard/)
    await expect(secondPage.getByTestId('page-container')).toBeVisible()

    let releaseLogout: (() => void) | undefined
    let markLogoutHeld: (() => void) | undefined
    const logoutHeld = new Promise<void>((resolve) => (markLogoutHeld = resolve))
    const releaseGate = new Promise<void>((resolve) => (releaseLogout = resolve))
    await page.route('**/api/v1/auth/logout', async (route) => {
      const response = await route.fetch()
      markLogoutHeld?.()
      await releaseGate
      await route.fulfill({ response })
    })

    let reloginRequests = 0
    await secondPage.route('**/api/v1/auth/login', async (route) => {
      reloginRequests += 1
      await route.continue()
    })

    await page.getByTestId('user-menu').click()
    await page.getByTestId('user-logout').click()
    await logoutHeld
    await expect(secondPage).toHaveURL(/\/login/)

    await secondPage.getByTestId('login-username').fill('admin')
    await secondPage.getByTestId('login-password').fill('admin')
    await secondPage.getByTestId('login-submit').click()
    await secondPage.waitForTimeout(200)
    expect(reloginRequests).toBe(0)

    releaseLogout?.()
    await expect.poll(() => reloginRequests).toBe(1)
    await expect(secondPage).toHaveURL(/\/dashboard/)
    await expect(secondPage.getByTestId('page-container')).toBeVisible()
    const sessionCookies = await context.cookies()
    expect(sessionCookies.some((cookie) => cookie.name === 'koi_refresh')).toBe(true)
    expect(sessionCookies.some((cookie) => cookie.name === 'koi_csrf')).toBe(true)

    const refreshResponse = secondPage.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/v1/auth/refresh'
    )
    await secondPage.reload()
    expect((await refreshResponse).status()).toBe(200)
    await expect(secondPage).toHaveURL(/\/dashboard/)

    await secondPage.getByTestId('user-menu').click()
    const finalLogoutResponse = secondPage.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/v1/auth/logout'
    )
    await secondPage.getByTestId('user-logout').click()
    expect((await finalLogoutResponse).status()).toBe(200)
    await expect(secondPage).toHaveURL(/\/login/)
    await secondPage.close()
  })

  test('invalidates locally while an older refresh still holds the Cookie lock', async ({
    context,
    page
  }) => {
    await page.goto('/login')
    await page.getByTestId('login-username').fill('admin')
    await page.getByTestId('login-password').fill('admin')
    await page.getByTestId('login-submit').click()
    await expect(page).toHaveURL(/\/dashboard/)

    const secondPage = await context.newPage()
    let releaseRefresh: (() => void) | undefined
    let markRefreshHeld: (() => void) | undefined
    const refreshHeld = new Promise<void>((resolve) => (markRefreshHeld = resolve))
    const releaseGate = new Promise<void>((resolve) => (releaseRefresh = resolve))
    await secondPage.route('**/api/v1/auth/refresh', async (route) => {
      const response = await route.fetch()
      markRefreshHeld?.()
      await releaseGate
      await route.fulfill({ response })
    })
    const secondNavigation = secondPage.goto('/dashboard')
    await refreshHeld

    let logoutRequests = 0
    await page.route('**/api/v1/auth/logout', async (route) => {
      logoutRequests += 1
      await route.continue()
    })
    const logoutResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/v1/auth/logout'
    )

    await page.getByTestId('user-menu').click()
    await page.getByTestId('user-logout').click()

    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByTestId('login-view')).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('app:auth:user'))).toBeNull()
    expect(logoutRequests).toBe(0)

    releaseRefresh?.()
    expect((await logoutResponse).status()).toBe(200)
    await secondNavigation
    await expect(secondPage).toHaveURL(/\/login/)
    const finalCookies = await context.cookies()
    expect(finalCookies.some((cookie) => cookie.name === 'koi_refresh')).toBe(false)
    expect(finalCookies.some((cookie) => cookie.name === 'koi_csrf')).toBe(false)
    await secondPage.close()
  })

  test('restores a reloaded dashboard through the refresh cookie', async ({ page }) => {
    await page.goto('/login')
    await page.getByTestId('login-username').fill('admin')
    await page.getByTestId('login-password').fill('admin')
    await page.getByTestId('login-submit').click()
    await expect(page).toHaveURL(/\/dashboard/)

    expect(await page.evaluate(() => localStorage.getItem('app:auth:token'))).toBeNull()
    expect(await page.evaluate(() => localStorage.getItem('app:auth:refresh_token'))).toBeNull()
    const refreshResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/v1/auth/refresh'
    )
    await page.reload()

    expect((await refreshResponse).status()).toBe(200)
    await expect(page).toHaveURL(/\/dashboard/)
    await expect(page.getByTestId('page-container')).toBeVisible()
  })

  test('keeps the authenticated session and exposes a retry path when menus fail', async ({
    page
  }) => {
    await page.route('**/api/v1/auth/menus', async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'UNAVAILABLE',
          message: 'Menu service unavailable.',
          requestId: 'e2e-menu-failure',
          data: null
        })
      })
    })
    await page.goto('/login')
    await page.getByTestId('login-username').fill('admin')
    await page.getByTestId('login-password').fill('admin')
    await page.getByTestId('login-submit').click()

    await expect(page).toHaveURL(/\/503/)
    await expect(page.getByTestId('error-page')).toContainText('Navigation unavailable')
    expect(await page.evaluate(() => localStorage.getItem('app:auth:user'))).not.toBeNull()
    expect((await page.context().cookies()).some((cookie) => cookie.name === 'koi_csrf')).toBe(true)

    const refreshResponse = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/v1/auth/refresh'
    )
    await page.reload()
    expect((await refreshResponse).status()).toBe(200)
    await expect(page).toHaveURL(/\/503/)
    await expect(page.getByTestId('error-page')).toContainText('Navigation unavailable')

    await page.unroute('**/api/v1/auth/menus')
    await page.getByRole('button', { name: 'Back to home' }).click()

    await expect(page).toHaveURL(/\/dashboard/)
    await expect(page.getByTestId('page-container')).toBeVisible()
  })
})
