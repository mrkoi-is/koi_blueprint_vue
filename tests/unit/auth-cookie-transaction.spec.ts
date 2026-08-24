import { afterEach, describe, expect, it, vi } from 'vitest'
import { runAuthCookieTransaction } from '@/core/api/auth-cookie-transaction'

const originalLocksDescriptor = Object.getOwnPropertyDescriptor(navigator, 'locks')

function setNavigatorLocks(value: LockManager | undefined): void {
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value
  })
}

function createSerialLockManager(): LockManager {
  let tail: Promise<void> = Promise.resolve()
  const request = vi.fn(
    <T>(_name: string, _options: LockOptions, callback: (lock: Lock) => Promise<T>): Promise<T> => {
      const result = tail.then(() =>
        callback({ name: 'koi-auth-cookie-transaction', mode: 'exclusive' } as Lock)
      )
      tail = result.then(
        () => undefined,
        () => undefined
      )
      return result
    }
  )
  return { request } as unknown as LockManager
}

describe('auth Cookie transaction', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    if (originalLocksDescriptor) {
      Object.defineProperty(navigator, 'locks', originalLocksDescriptor)
    } else {
      Reflect.deleteProperty(navigator, 'locks')
    }
  })

  it('serializes operations through one Web Locks name', async () => {
    setNavigatorLocks(createSerialLockManager())
    const events: string[] = []
    let releaseLogout: (() => void) | undefined
    const logout = runAuthCookieTransaction('logout', async () => {
      events.push('logout:start')
      await new Promise<void>((resolve) => (releaseLogout = resolve))
      events.push('logout:end')
    })
    await vi.waitFor(() => expect(events).toEqual(['logout:start']))

    const login = runAuthCookieTransaction('login', async () => {
      events.push('login:start')
    })
    await Promise.resolve()
    expect(events).toEqual(['logout:start'])

    releaseLogout?.()
    await Promise.all([logout, login])
    expect(events).toEqual(['logout:start', 'logout:end', 'login:start'])
  })

  it('does not rerun a failed task', async () => {
    setNavigatorLocks(createSerialLockManager())
    const task = vi.fn().mockRejectedValue(new Error('login failed'))

    await expect(runAuthCookieTransaction('login', task)).rejects.toThrow('login failed')

    expect(task).toHaveBeenCalledOnce()
  })

  it('fails closed before the task when Web Locks is unavailable', () => {
    setNavigatorLocks(undefined)
    const task = vi.fn().mockResolvedValue(undefined)

    expect(() => runAuthCookieTransaction('login', task)).toThrow(
      'Authentication Cookie transaction requires the Web Locks API.'
    )
    expect(task).not.toHaveBeenCalled()
  })
})
