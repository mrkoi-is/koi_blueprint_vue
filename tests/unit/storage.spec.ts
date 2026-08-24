import { afterEach, describe, expect, it, vi } from 'vitest'
import { storage } from '@/shared/utils/storage'

describe('local storage utility', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('returns true only after the serialized value can be read back', () => {
    expect(storage.set('verified', { enabled: true })).toBe(true)
    expect(storage.get('verified')).toEqual({ enabled: true })
  })

  it('returns false when the browser rejects persistence', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage disabled', 'SecurityError')
    })

    expect(storage.set('blocked', true)).toBe(false)
  })
})
