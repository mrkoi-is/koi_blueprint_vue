import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createApiClient } from '@/core/api/client'
import { ApiError } from '@/core/api/types'
import axios from 'axios'
import MockAdapter from 'axios-mock-adapter'
import { storage } from '@/shared/utils'

// Mock storage to control token reads
vi.mock('@/shared/utils', () => ({
  storage: {
    getRaw: vi.fn(),
    setRaw: vi.fn(),
    remove: vi.fn()
  }
}))

// Mock notifier
vi.mock('@/core/api/notifier', () => ({
  apiNotifier: {
    error: vi.fn()
  }
}))

describe('HTTP API Client', () => {
  let mockAdapter: MockAdapter
  let client: ReturnType<typeof createApiClient>

  beforeEach(() => {
    vi.clearAllMocks()
    client = createApiClient('http://localhost:8080/api')
    mockAdapter = new MockAdapter(client)
  })

  it('adds Authorization header if token exists', async () => {
    vi.mocked(storage.getRaw).mockImplementation((key) => {
      if (key === 'auth:token') return 'fake-token'
      return null
    })

    mockAdapter.onGet('/test').reply(200, { code: 'OK', message: 'Success', data: 'data' })

    const response = await client.get('/test')
    expect(response.config.headers?.Authorization).toBe('Bearer fake-token')
  })

  it('skips Authorization header if skipAuth is true', async () => {
    vi.mocked(storage.getRaw).mockImplementation(() => 'fake-token')
    mockAdapter.onGet('/test').reply(200, { code: 'OK', message: 'Success', data: 'data' })

    const response = await client.get('/test', { skipAuth: true } as any)
    expect(response.config.headers?.Authorization).toBeUndefined()
  })

  it('unwraps envelope on success', async () => {
    mockAdapter.onGet('/test').reply(200, {
      code: 'OK',
      message: 'Success',
      data: { id: 123 }
    })

    const response = await client.get('/test')
    expect(response.data).toEqual({ id: 123 })
  })

  it('throws ApiError on business failure (e.g. status 200 but code != OK)', async () => {
    mockAdapter.onGet('/test').reply(200, {
      code: 'VALIDATION_FAILED',
      message: 'Invalid input',
      data: null
    })

    await expect(client.get('/test')).rejects.toThrow(ApiError)
  })
})
