import { expect, test } from '@playwright/test'

function cookieValue(setCookieHeaders: string[], name: string): string {
  const prefix = `${name}=`
  const cookie = setCookieHeaders
    .flatMap((header) => header.split(/,(?=\s*[^;,]+=)/))
    .map((header) => header.trim())
    .find((header) => header.startsWith(prefix))

  if (!cookie) throw new Error(`Missing ${name} cookie in mock login response.`)
  return decodeURIComponent(cookie.slice(prefix.length).split(';', 1)[0] ?? '')
}

test.describe('Mock authentication contract', () => {
  test('returns HTTP 401 for invalid credentials', async ({ request }) => {
    const response = await request.post('/api/v1/auth/login', {
      data: { username: 'admin', password: 'invalid' }
    })

    expect(response.status()).toBe(401)
    await expect(response.json()).resolves.toMatchObject({
      code: 'AUTH_INVALID_CREDENTIALS',
      data: null,
      requestId: expect.any(String)
    })
  })

  test('rejects logout with a valid bearer but missing CSRF proof', async ({ request }) => {
    const loginResponse = await request.post('/api/v1/auth/login', {
      data: { username: 'admin', password: 'admin' }
    })
    expect(loginResponse.status()).toBe(200)
    const loginEnvelope = (await loginResponse.json()) as {
      data: { accessToken: string }
    }

    const logoutResponse = await request.post('/api/v1/auth/logout', {
      headers: { Authorization: `Bearer ${loginEnvelope.data.accessToken}` }
    })

    expect(logoutResponse.status()).toBe(401)
    await expect(logoutResponse.json()).resolves.toMatchObject({
      code: 'UNAUTHENTICATED',
      data: null,
      requestId: expect.any(String)
    })

    // 登出被拒绝后原会话必须仍然有效。
    const meResponse = await request.get('/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${loginEnvelope.data.accessToken}` }
    })
    expect(meResponse.status()).toBe(200)
  })

  test('revokes old access, refresh, and CSRF credentials on logout', async ({ request }) => {
    const loginResponse = await request.post('/api/v1/auth/login', {
      data: { username: 'admin', password: 'admin' }
    })
    expect(loginResponse.status()).toBe(200)

    const loginEnvelope = (await loginResponse.json()) as {
      data: { accessToken: string }
    }
    const setCookieHeaders = loginResponse
      .headersArray()
      .filter(({ name }) => name.toLowerCase() === 'set-cookie')
      .map(({ value }) => value)
    const refreshToken = cookieValue(setCookieHeaders, 'koi_refresh')
    const csrfToken = cookieValue(setCookieHeaders, 'koi_csrf')
    const oldCookieHeader = `koi_refresh=${encodeURIComponent(refreshToken)}; koi_csrf=${encodeURIComponent(csrfToken)}`

    const logoutResponse = await request.post('/api/v1/auth/logout', {
      headers: {
        Authorization: `Bearer ${loginEnvelope.data.accessToken}`,
        Cookie: oldCookieHeader,
        'X-CSRF-Token': csrfToken
      }
    })
    expect(logoutResponse.status()).toBe(200)

    const replacementLogin = await request.post('/api/v1/auth/login', {
      data: { username: 'admin', password: 'admin' }
    })
    expect(replacementLogin.status()).toBe(200)

    const oldAccessResponse = await request.get('/api/v1/auth/me', {
      headers: { Authorization: `Bearer ${loginEnvelope.data.accessToken}` }
    })
    expect(oldAccessResponse.status()).toBe(401)

    const oldRefreshResponse = await request.post('/api/v1/auth/refresh', {
      headers: {
        Cookie: oldCookieHeader,
        'X-CSRF-Token': csrfToken
      }
    })
    expect(oldRefreshResponse.status()).toBe(401)
  })
})
