import { useTracedApi } from '@/shared/composables/useApi'
import { observations } from '@/core/observations'
import { traceGeneratedRequest } from '@/core/api/mutator'
import { authApi } from '@/modules/auth/api'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MockAdapter from 'axios-mock-adapter'
import type { AxiosRequestConfig } from 'axios'
import {
  apiClient,
  clearAuthState,
  clearLogoutCredentials,
  createApiClient,
  getCSRFToken,
  getAuthSessionEpoch,
  getAuthToken,
  replaceAuthSession,
  setAuthRefreshHandler,
  setAuthToken,
  setUnauthorizedNavigationHandler,
  type RequestExtras
} from '@/core/api/client'
import { ApiError } from '@/core/api/types'
import { apiNotifier } from '@/core/api/notifier'

vi.mock('@/core/api/notifier', () => ({
  apiNotifier: {
    error: vi.fn()
  }
}))

describe('HTTP API client', () => {
  let mockAdapter: MockAdapter
  let client: ReturnType<typeof createApiClient>

  beforeEach(() => {
    vi.clearAllMocks()
    setAuthToken(null)
    setAuthRefreshHandler(null, null)
    setUnauthorizedNavigationHandler(null)
    window.history.replaceState({}, '', '/login')
    document.cookie = 'koi_csrf=; Max-Age=0; Path=/'
    client = createApiClient('http://localhost:8080/api', { retryDelay: () => 0 })
    mockAdapter = new MockAdapter(client)
  })

  it('correlates a real client interceptor and a composable through nextTick', async () => {
    mockAdapter
      .onGet('/query')
      .reply(200, { code: 'OK', message: 'ok', requestId: 'r', data: 'ready' })
    const api = useTracedApi<string, []>(async ({ headers }) => {
      const res = await client.get<string>('/query', { headers })
      expect(res.config.headers.get('X-Koi-Attempt')).toBe('1')
      expect(res.config.headers.get('X-Koi-Parent')).not.toBe(headers['X-Koi-Parent'])
      return res.data
    })
    await api.execute()
    await Promise.resolve()
    const rows = observations.snapshot().recent
    const op = rows.filter((r) => r.action === 'api.operation').pop()
    const connected = rows.filter((r) => r.id === op?.id)
    expect(connected.map((r) => r.action)).toEqual(['http.request', 'api.operation', 'api.apply'])
    expect(connected[0]?.parentSpan).toBe(op?.span)
    expect(api.data.value).toBe('ready')
  })

  it('追踪同一重试的不同尝试，外部来源不附带内部标识', async () => {
    mockAdapter
      .onGet('/retry-trace')
      .replyOnce(503)
      .onGet('/retry-trace')
      .reply(200, { code: 'OK', message: 'ok', requestId: 'r', data: 1 })
    await client.get('/retry-trace')
    const [a, b] = mockAdapter.history.get
    expect(a?.headers?.['X-Koi-Trace']).toMatch(/^[a-f0-9]{32}$/)
    expect(b?.headers?.['X-Koi-Trace']).toBe(a?.headers?.['X-Koi-Trace'])
    expect(b?.headers?.['X-Koi-Parent']).not.toBe(a?.headers?.['X-Koi-Parent'])
    expect(b?.headers?.['X-Koi-Attempt']).toBe('2')
    mockAdapter.onGet('https://example.org/other').reply(200, {})
    const result = await client.get('https://example.org/other', {
      headers: {
        'X-Koi-Trace': 'a'.repeat(32),
        'X-Koi-Parent': 'b'.repeat(16),
        'X-Koi-Attempt': '1'
      }
    })
    for (const key of ['Trace', 'Parent', 'Attempt'])
      expect(result.config.headers.has('X-Koi-' + key)).toBe(false)
  })

  it('keeps the access token in memory and sends credential cookies', async () => {
    setAuthToken('memory-only-token')
    mockAdapter
      .onGet('/test')
      .reply(200, { code: 'OK', message: 'Success', requestId: 'req-test', data: 'data' })

    const response = await client.get('/test')

    expect(response.config.headers.Authorization).toBe('Bearer memory-only-token')
    expect(client.defaults.withCredentials).toBe(true)
    expect(window.localStorage.getItem('app:auth:token')).toBeNull()
  })

  it('does not attach Authorization when skipAuth is enabled', async () => {
    setAuthToken('memory-only-token')
    mockAdapter
      .onGet('/public')
      .reply(200, { code: 'OK', message: 'Success', requestId: 'req-public', data: null })

    const response = await client.get('/public', {
      skipAuth: true
    } as AxiosRequestConfig & RequestExtras)

    expect(response.config.headers.Authorization).toBeUndefined()
  })

  it('adds the double-submit CSRF header to mutation requests', async () => {
    document.cookie = 'koi_csrf=csrf-token; Path=/'
    mockAdapter
      .onPost('/mutation')
      .reply(200, { code: 'OK', message: 'Success', requestId: 'req-csrf', data: null })

    const response = await client.post('/mutation', { enabled: true })

    expect(response.config.headers['X-CSRF-Token']).toBe('csrf-token')
  })

  it('atomically replaces an auth session without deleting or suppressing the new CSRF proof', async () => {
    setAuthToken('old-session-token')
    document.cookie = 'koi_csrf=new-session-csrf; Path=/'
    clearAuthState({ preserveSharedCSRF: true })
    const epochBeforeReplacement = getAuthSessionEpoch()

    replaceAuthSession('new-session-token')
    mockAdapter.onPost('/mutation').reply(200, {
      code: 'OK',
      message: 'Success',
      requestId: 'req-new-session',
      data: null
    })

    const response = await client.post('/mutation', { enabled: true })

    expect(getAuthSessionEpoch()).toBe(epochBeforeReplacement + 1)
    expect(getAuthToken()).toBe('new-session-token')
    expect(getCSRFToken()).toBe('new-session-csrf')
    expect(response.config.headers.Authorization).toBe('Bearer new-session-token')
    expect(response.config.headers['X-CSRF-Token']).toBe('new-session-csrf')
  })

  it('does not leak auth or CSRF headers to a cross-origin absolute URL', async () => {
    setAuthToken('memory-only-token')
    document.cookie = 'koi_csrf=csrf-token; Path=/'
    mockAdapter.onPost('https://uploads.example.test/object').reply(200, {
      code: 'OK',
      message: 'Success',
      requestId: 'req-cross-origin',
      data: null
    })

    const response = await client.post('https://uploads.example.test/object', { content: 'safe' })

    expect(response.config.headers.Authorization).toBeUndefined()
    expect(response.config.headers['X-CSRF-Token']).toBeUndefined()
    expect(response.config.withCredentials).toBe(false)
  })

  it('does not let a request-level baseURL override redefine the trusted API origin', async () => {
    setAuthToken('memory-only-token')
    document.cookie = 'koi_csrf=csrf-token; Path=/'
    const externalOrigin = 'https://uploads.example.test'
    const externalUrl = `${externalOrigin}/object`
    mockAdapter.onPost(externalUrl).reply(200, {
      code: 'OK',
      message: 'Success',
      requestId: 'req-cross-origin-base-override',
      data: null
    })

    const response = await client.post(
      externalUrl,
      { content: 'safe' },
      { baseURL: externalOrigin }
    )

    expect(response.config.headers.Authorization).toBeUndefined()
    expect(response.config.headers['X-CSRF-Token']).toBeUndefined()
    expect(response.config.withCredentials).toBe(false)
  })

  it('does not let a cross-origin 401 affect the API auth session', async () => {
    const refreshHandler = vi.fn().mockResolvedValue(false)
    const invalidateSession = vi.fn()
    const navigateToLogin = vi.fn()
    setAuthToken('current-session-token')
    setAuthRefreshHandler(refreshHandler, invalidateSession)
    setUnauthorizedNavigationHandler(navigateToLogin)
    mockAdapter.onPost('//downloads.example.test/private').reply(401, {
      code: 'UNAUTHENTICATED',
      message: 'External authorization required',
      requestId: 'external-401',
      data: null
    })

    await expect(
      client.post('//downloads.example.test/private', { download: true })
    ).rejects.toBeInstanceOf(ApiError)

    expect(refreshHandler).not.toHaveBeenCalled()
    expect(invalidateSession).not.toHaveBeenCalled()
    expect(navigateToLogin).not.toHaveBeenCalled()
    expect(apiNotifier.error).not.toHaveBeenCalled()
    expect(getAuthToken()).toBe('current-session-token')
    expect(mockAdapter.history.post[0]?.headers?.Authorization).toBeUndefined()
    expect(mockAdapter.history.post[0]?.headers?.['X-CSRF-Token']).toBeUndefined()
    expect(mockAdapter.history.post[0]?.withCredentials).toBe(false)
  })

  it('clears the in-memory session when the browser rejects Cookie cleanup', () => {
    const cookieSetter = vi.spyOn(document, 'cookie', 'set').mockImplementation(() => {
      throw new DOMException('Cookie writes disabled', 'SecurityError')
    })
    setAuthToken('expired-token')

    expect(() => clearAuthState()).not.toThrow()
    expect(getAuthToken()).toBeNull()

    cookieSetter.mockRestore()
  })

  it('uses the saved bearer and latest locked CSRF proof only for an explicitly marked logout', async () => {
    setAuthToken('logout-token')
    document.cookie = 'koi_csrf=logout-csrf; Path=/'
    clearAuthState({ preserveLogoutCredentials: true })
    expect(getCSRFToken()).toBe('logout-csrf')
    document.cookie = 'koi_csrf=rotated-csrf; Path=/'
    mockAdapter.onPost('/v1/auth/logout').reply(200, {
      code: 'OK',
      message: 'Success',
      requestId: 'req-unmarked-logout',
      data: true
    })
    mockAdapter.onPost('/session/revoke').reply(200, {
      code: 'OK',
      message: 'Success',
      requestId: 'req-marked-logout',
      data: true
    })
    mockAdapter.onPost('/mutation').reply(200, {
      code: 'OK',
      message: 'Success',
      requestId: 'req-after-logout',
      data: null
    })

    const unmarkedResponse = await client.post('/v1/auth/logout')
    const logoutResponse = await client.post('/session/revoke', undefined, {
      useLogoutCredentials: true,
      skipAuthRefresh: true,
      skipRetry: true
    } as AxiosRequestConfig & RequestExtras)
    const mutationResponse = await client.post('/mutation')

    expect(unmarkedResponse.config.headers.Authorization).toBeUndefined()
    expect(unmarkedResponse.config.headers['X-CSRF-Token']).toBeUndefined()
    expect(logoutResponse.config.headers.Authorization).toBe('Bearer logout-token')
    expect(logoutResponse.config.headers['X-CSRF-Token']).toBe('rotated-csrf')
    expect(mutationResponse.config.headers.Authorization).toBeUndefined()
    expect(mutationResponse.config.headers['X-CSRF-Token']).toBeUndefined()

    clearLogoutCredentials()
    expect(getCSRFToken()).toBeNull()
  })

  it('deduplicates concurrent refreshes and replays requests with the rotated token', async () => {
    let refreshCalls = 0
    setAuthToken('expired-token')
    setAuthRefreshHandler(async () => {
      refreshCalls += 1
      await Promise.resolve()
      setAuthToken('rotated-token')
      return true
    })
    mockAdapter.onGet('/protected').reply((config) => {
      if (config.headers?.Authorization === 'Bearer rotated-token') {
        return [
          200,
          { code: 'OK', message: 'Success', requestId: 'req-refreshed', data: 'allowed' }
        ]
      }
      return [
        401,
        { code: 'UNAUTHENTICATED', message: 'Expired', requestId: 'req-expired', data: null }
      ]
    })

    const responses = await Promise.all([client.get('/protected'), client.get('/protected')])

    expect(refreshCalls).toBe(1)
    expect(responses.map((response) => response.data)).toEqual(['allowed', 'allowed'])
  })

  it('never refreshes the same failed request more than once', async () => {
    let refreshCalls = 0
    setAuthToken('expired-token')
    setAuthRefreshHandler(async () => {
      refreshCalls += 1
      setAuthToken('still-invalid-token')
      return true
    })
    mockAdapter.onGet('/forbidden-session').reply(401, {
      code: 'UNAUTHENTICATED',
      message: 'Expired',
      requestId: 'req-forbidden',
      data: null
    })

    await expect(client.get('/forbidden-session')).rejects.toBeInstanceOf(ApiError)

    expect(refreshCalls).toBe(1)
    expect(mockAdapter.history.get).toHaveLength(2)
  })

  it('does not replay a request after the session is invalidated during refresh', async () => {
    let beginRefresh: (() => void) | undefined
    let resolveRefresh: ((success: boolean) => void) | undefined
    const refreshStarted = new Promise<void>((resolve) => {
      beginRefresh = resolve
    })
    const invalidateSession = vi.fn()
    const navigateToLogin = vi.fn()

    setAuthToken('expired-token')
    setAuthRefreshHandler(
      () =>
        new Promise<boolean>((resolve) => {
          beginRefresh?.()
          resolveRefresh = resolve
        }),
      invalidateSession
    )
    setUnauthorizedNavigationHandler(navigateToLogin)
    mockAdapter.onGet('/stale-session').reply(401, {
      code: 'UNAUTHENTICATED',
      message: 'Expired',
      requestId: 'req-stale',
      data: null
    })

    const request = client.get('/stale-session')
    await refreshStarted
    replaceAuthSession('new-session-token')
    resolveRefresh?.(true)

    await expect(request).rejects.toBeInstanceOf(ApiError)
    expect(mockAdapter.history.get).toHaveLength(1)
    expect(invalidateSession).not.toHaveBeenCalled()
    expect(navigateToLogin).not.toHaveBeenCalled()
    expect(apiNotifier.error).not.toHaveBeenCalled()
    expect(getAuthToken()).toBe('new-session-token')
  })

  it('invalidates and redirects the current session when refresh fails', async () => {
    const refreshHandler = vi.fn().mockResolvedValue(false)
    const invalidateSession = vi.fn(clearAuthState)
    const navigateToLogin = vi.fn()
    setAuthToken('expired-token')
    setAuthRefreshHandler(refreshHandler, invalidateSession)
    setUnauthorizedNavigationHandler(navigateToLogin)
    mockAdapter.onGet('/refresh-failed').reply(401, {
      code: 'UNAUTHENTICATED',
      message: 'Expired',
      requestId: 'req-refresh-failed',
      data: null
    })

    await expect(client.get('/refresh-failed')).rejects.toBeInstanceOf(ApiError)

    expect(refreshHandler).toHaveBeenCalledOnce()
    expect(invalidateSession).toHaveBeenCalledOnce()
    expect(navigateToLogin).toHaveBeenCalledOnce()
    expect(apiNotifier.error).toHaveBeenCalledOnce()
  })

  it('ignores a delayed 401 from an older auth session', async () => {
    let resolveResponse: ((response: [number, object]) => void) | undefined
    const responsePending = new Promise<[number, object]>((resolve) => {
      resolveResponse = resolve
    })
    const refreshHandler = vi.fn().mockResolvedValue(true)
    const invalidateSession = vi.fn()
    const navigateToLogin = vi.fn()

    setAuthToken('session-a-token')
    setAuthRefreshHandler(refreshHandler, invalidateSession)
    setUnauthorizedNavigationHandler(navigateToLogin)
    mockAdapter.onGet('/delayed-session-a').reply(() => responsePending)

    const request = client.get('/delayed-session-a')
    await vi.waitFor(() => expect(mockAdapter.history.get).toHaveLength(1))

    replaceAuthSession('session-b-token')
    resolveResponse?.([
      401,
      { code: 'UNAUTHENTICATED', message: 'Expired', requestId: 'req-delayed', data: null }
    ])

    await expect(request).rejects.toBeInstanceOf(ApiError)
    expect(refreshHandler).not.toHaveBeenCalled()
    expect(invalidateSession).not.toHaveBeenCalled()
    expect(navigateToLogin).not.toHaveBeenCalled()
    expect(apiNotifier.error).not.toHaveBeenCalled()
  })

  it('handles a replay 401 with one notification and one navigation', async () => {
    const navigateToLogin = vi.fn()
    const invalidateSession = vi.fn(clearAuthState)
    setUnauthorizedNavigationHandler(navigateToLogin)
    setAuthToken('expired-token')
    setAuthRefreshHandler(async () => {
      setAuthToken('still-invalid-token')
      return true
    }, invalidateSession)
    mockAdapter.onGet('/replay-unauthorized').reply(401, {
      code: 'UNAUTHENTICATED',
      message: 'Expired',
      requestId: 'req-replay',
      data: null
    })

    await expect(client.get('/replay-unauthorized')).rejects.toBeInstanceOf(ApiError)

    expect(apiNotifier.error).toHaveBeenCalledTimes(1)
    expect(invalidateSession).toHaveBeenCalledOnce()
    expect(navigateToLogin).toHaveBeenCalledOnce()
  })

  it('retries a safe read request at most twice', async () => {
    mockAdapter
      .onGet('/unstable')
      .replyOnce(503, {
        code: 'UNAVAILABLE',
        message: 'Retry',
        requestId: 'req-retry-1',
        data: null
      })
      .onGet('/unstable')
      .replyOnce(503, {
        code: 'UNAVAILABLE',
        message: 'Retry',
        requestId: 'req-retry-2',
        data: null
      })
      .onGet('/unstable')
      .reply(200, { code: 'OK', message: 'Success', requestId: 'req-ready', data: 'ready' })

    const response = await client.get('/unstable')

    expect(response.data).toBe('ready')
    expect(mockAdapter.history.get).toHaveLength(3)
  })

  it('does not retry business writes or authentication failures', async () => {
    mockAdapter.onPost('/mutation').reply(503, {
      code: 'UNAVAILABLE',
      message: 'Retry',
      requestId: 'req-write',
      data: null
    })
    mockAdapter.onGet('/unauthorized').reply(401, {
      code: 'UNAUTHENTICATED',
      message: 'Expired',
      requestId: 'req-unauthorized',
      data: null
    })

    await expect(client.post('/mutation', { enabled: true })).rejects.toBeInstanceOf(ApiError)
    await expect(
      client.get('/unauthorized', {
        skipAuthRefresh: true
      } as AxiosRequestConfig & RequestExtras)
    ).rejects.toBeInstanceOf(ApiError)

    expect(mockAdapter.history.post).toHaveLength(1)
    expect(mockAdapter.history.get).toHaveLength(1)
  })

  it('does not retry a safe read when the operation policy explicitly disables retries', async () => {
    mockAdapter.onGet('/operation-with-explicit-policy').reply(503, {
      code: 'UNAVAILABLE',
      message: 'Retry disabled',
      requestId: 'req-no-retry',
      data: null
    })

    await expect(
      client.get('/operation-with-explicit-policy', {
        skipRetry: true
      } as AxiosRequestConfig & RequestExtras)
    ).rejects.toBeInstanceOf(ApiError)

    expect(mockAdapter.history.get).toHaveLength(1)
  })

  it('notifies only after all safe-request retries are exhausted', async () => {
    mockAdapter.onGet('/offline').networkError()

    await expect(client.get('/offline')).rejects.toBeInstanceOf(ApiError)

    expect(mockAdapter.history.get).toHaveLength(3)
    expect(apiNotifier.error).toHaveBeenCalledTimes(1)
  })

  it('unwraps successful envelopes and rejects business failures', async () => {
    mockAdapter.onGet('/success').reply(200, {
      code: 'OK',
      message: 'Success',
      requestId: 'req-success',
      data: { id: 123 }
    })
    mockAdapter.onGet('/business-error').reply(200, {
      code: 'VALIDATION_FAILED',
      message: 'Invalid input',
      requestId: 'req-business-error',
      data: null
    })

    await expect(client.get('/success').then((response) => response.data)).resolves.toEqual({
      id: 123
    })
    await expect(client.get('/business-error')).rejects.toBeInstanceOf(ApiError)
  })

  it('fails closed on a malformed successful response', async () => {
    mockAdapter.onGet('/malformed').reply(200, { message: 'Missing code', data: null })

    await expect(client.get('/malformed')).rejects.toBeInstanceOf(ApiError)

    expect(apiNotifier.error).toHaveBeenCalledTimes(1)
  })

  it('fails closed when a successful envelope omits requestId', async () => {
    mockAdapter.onGet('/missing-request-id').reply(200, {
      code: 'OK',
      message: 'Success',
      data: null
    })

    await expect(client.get('/missing-request-id')).rejects.toMatchObject({
      name: 'ApiError',
      code: 'UNKNOWN'
    })
  })

  it.each([401, 500])(
    'fails closed when an HTTP %i error envelope omits requestId',
    async (status) => {
      mockAdapter.onGet(`/malformed-error-${status}`).reply(status, {
        code: 'INVALID_ENVELOPE',
        message: 'Invalid input',
        data: null
      })

      await expect(
        client.get(`/malformed-error-${status}`, {
          skipAuth: true
        } as AxiosRequestConfig & RequestExtras)
      ).rejects.toMatchObject({
        name: 'ApiError',
        code: 'UNKNOWN',
        message: 'Unexpected response shape',
        status,
        requestId: undefined
      })
    }
  )
})

it('关联仪表盘生成请求，同时隔离并发调用和同步异常', async () => {
  const mock = new MockAdapter(apiClient)
  mock
    .onGet('/auth/me')
    .reply(200, { code: 'OK', message: 'ok', requestId: 'r', data: { id: 'example' } })
  try {
    const headers = { 'X-Koi-Trace': 'a'.repeat(32), 'X-Koi-Parent': 'c'.repeat(16) }
    expect(() =>
      traceGeneratedRequest(headers, () => {
        throw new Error('setup')
      })
    ).toThrow('setup')
    const free = authApi.me()
    const tagged = traceGeneratedRequest(headers, authApi.me)
    const other = authApi.me()
    await Promise.all([free, tagged, other])
    const ids = mock.history.get.map((call) => call.headers?.['X-Koi-Trace'])
    expect(ids[1]).toBe(headers['X-Koi-Trace'])
    expect(new Set(ids).size).toBe(3)
  } finally {
    mock.restore()
  }
})
