import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useApi } from '@/shared/composables/useApi'
import { ref } from 'vue'

describe('useApi Composable', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('sets data on successful execution', async () => {
    const mockFetcher = vi.fn().mockResolvedValue({ id: 1, name: 'Test' })
    const { data, loading, error, execute } = useApi(mockFetcher)

    expect(loading.value).toBe(false)
    expect(data.value).toBeNull()

    const promise = execute()
    expect(loading.value).toBe(true)
    
    await promise

    expect(loading.value).toBe(false)
    expect(data.value).toEqual({ id: 1, name: 'Test' })
    expect(error.value).toBeNull()
  })

  it('sets error on failed execution', async () => {
    const mockError = new Error('Network error')
    const mockFetcher = vi.fn().mockRejectedValue(mockError)
    const { data, loading, error, execute } = useApi(mockFetcher)

    try {
      await execute()
    } catch {
      // Ignored for test
    }

    expect(loading.value).toBe(false)
    expect(data.value).toBeNull()
    expect(error.value).toBe(mockError)
  })

  it('supports immediate execution', async () => {
    const mockFetcher = vi.fn().mockResolvedValue('Immediate Result')
    const { data } = useApi(mockFetcher, { immediate: true })
    
    // Allow macro-task queue to flush if needed, but immediate in setup
    // usually means it starts right away.
    await vi.runAllTimersAsync()
    expect(data.value).toBe('Immediate Result')
  })

  it('clears state when reset is called', async () => {
    const mockFetcher = vi.fn().mockResolvedValue('Data')
    const { data, error, execute, reset } = useApi(mockFetcher)

    await execute()
    expect(data.value).toBe('Data')

    reset()
    expect(data.value).toBeNull()
    expect(error.value).toBeNull()
  })
})
