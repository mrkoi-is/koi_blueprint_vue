import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AxiosRequestConfig } from 'axios'
import { apiClient, type RequestExtras } from '@/core/api/client'
import {
  generatedRequest,
  logoutGeneratedRequest,
  publicAuthGeneratedRequest
} from '@/core/api/mutator'
import type { ApiError } from '@/core/api/types'

vi.mock('@/core/api/client', () => ({
  apiClient: {
    request: vi.fn()
  },
  isApiEnvelope: (value: unknown) =>
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { code?: unknown }).code === 'string' &&
    typeof (value as { message?: unknown }).message === 'string' &&
    typeof (value as { requestId?: unknown }).requestId === 'string' &&
    Object.prototype.hasOwnProperty.call(value, 'data'),
  reportApiError: vi.fn()
}))

type GeneratedConfig = AxiosRequestConfig & RequestExtras

describe('Orval custom mutator', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('applies the explicit public policy to login operations', async () => {
    vi.mocked(apiClient.request).mockResolvedValueOnce({
      data: { code: 'OK', message: 'Success', requestId: 'req-1', data: { accessToken: 'token' } },
      status: 200
    } as never)

    await publicAuthGeneratedRequest({
      url: '/auth/login',
      method: 'POST',
      data: { username: 'admin' }
    })

    const config = vi.mocked(apiClient.request).mock.calls[0]?.[0] as GeneratedConfig
    expect(config).toMatchObject({
      url: '/auth/login',
      method: 'POST',
      skipAuth: true,
      skipAuthRefresh: true,
      skipRetry: true,
      rawResponse: true
    })
    expect(config.silent).toBe(true)
  })

  it('keeps refresh requests silent and outside the refresh interceptor', async () => {
    vi.mocked(apiClient.request).mockResolvedValueOnce({
      data: { code: 'OK', message: 'Success', requestId: 'req-2', data: {} },
      status: 200
    } as never)

    await publicAuthGeneratedRequest({ url: '/auth/refresh', method: 'POST' })

    const config = vi.mocked(apiClient.request).mock.calls[0]?.[0] as GeneratedConfig
    expect(config).toMatchObject({
      url: '/auth/refresh',
      skipAuth: true,
      skipAuthRefresh: true,
      skipRetry: true,
      silent: true,
      rawResponse: true
    })
  })

  it('preserves authentication for generated protected operations', async () => {
    vi.mocked(apiClient.request).mockResolvedValueOnce({
      data: { code: 'OK', message: 'Success', requestId: 'req-3', data: [] },
      status: 200
    } as never)

    await generatedRequest({ url: '/auth/menus', method: 'GET' })

    const config = vi.mocked(apiClient.request).mock.calls[0]?.[0] as GeneratedConfig
    expect(config).toMatchObject({
      url: '/auth/menus',
      skipAuth: false,
      skipAuthRefresh: false,
      rawResponse: true
    })
  })

  it('never refreshes a generated logout request', async () => {
    vi.mocked(apiClient.request).mockResolvedValueOnce({
      data: { code: 'OK', message: 'Success', requestId: 'req-logout', data: true },
      status: 200
    } as never)

    await logoutGeneratedRequest({ url: '/auth/logout', method: 'POST' })

    const config = vi.mocked(apiClient.request).mock.calls[0]?.[0] as GeneratedConfig
    expect(config).toMatchObject({
      url: '/auth/logout',
      skipAuth: false,
      skipAuthRefresh: true,
      skipRetry: true,
      useLogoutCredentials: true,
      rawResponse: true
    })
  })

  it('normalizes business failures returned in a successful HTTP response', async () => {
    vi.mocked(apiClient.request).mockResolvedValueOnce({
      data: {
        code: 'VALIDATION_FAILED',
        message: 'Invalid input',
        details: { field: 'username' },
        requestId: 'req-4',
        data: null
      },
      status: 200
    } as never)

    await expect(
      publicAuthGeneratedRequest({ url: '/auth/login', method: 'POST' })
    ).rejects.toMatchObject({
      name: 'ApiError',
      code: 'VALIDATION_FAILED',
      status: 200,
      details: { field: 'username' },
      requestId: 'req-4'
    } satisfies Partial<ApiError>)
  })

  it('rejects a successful response with a missing envelope code', async () => {
    vi.mocked(apiClient.request).mockResolvedValueOnce({
      data: { message: 'Missing code', requestId: 'req-malformed', data: null },
      status: 200
    } as never)

    await expect(
      publicAuthGeneratedRequest({ url: '/auth/login', method: 'POST' })
    ).rejects.toMatchObject({
      name: 'ApiError',
      code: 'UNKNOWN',
      status: 200
    } satisfies Partial<ApiError>)
  })
})
