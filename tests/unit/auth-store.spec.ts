import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useAuthStore } from '@/modules/auth/store'
import { authApi } from '@/modules/auth/api'
import { storage } from '@/shared/utils'

vi.mock('@/modules/auth/api', () => ({
  authApi: {
    login: vi.fn(),
    logout: vi.fn(),
    fetchMenus: vi.fn().mockResolvedValue([])
  }
}))

vi.mock('@/shared/utils', () => ({
  storage: {
    get: vi.fn().mockReturnValue(null),
    set: vi.fn(),
    remove: vi.fn(),
    getRaw: vi.fn(),
    setRaw: vi.fn()
  }
}))

vi.mock('@/core/api', () => ({
  setAuthToken: vi.fn(),
  setRefreshToken: vi.fn()
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({
    getRoutes: vi.fn().mockReturnValue([]),
    addRoute: vi.fn(),
    removeRoute: vi.fn()
  })
}))

describe('Auth Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('initializes with null user if no token in storage', () => {
    const store = useAuthStore()
    expect(store.isAuthenticated).toBe(false)
    expect(store.user).toBeNull()
  })

  it('login flow works and sets user profile', async () => {
    const store = useAuthStore()
    const mockUser = {
      id: '1',
      username: 'admin',
      displayName: 'Admin User',
      roles: ['SUPER_ADMIN']
    }

    vi.mocked(authApi.login).mockResolvedValueOnce({
      token: 'fake-token',
      refreshToken: 'fake-refresh',
      user: mockUser
    })

    const fakeRouter = { getRoutes: () => [], addRoute: () => {}, removeRoute: () => {} } as any
    await store.login({ username: 'admin', password: '123' }, fakeRouter)

    expect(store.isAuthenticated).toBe(true)
    expect(store.user).toEqual(mockUser)
    expect(storage.set).toHaveBeenCalled()
  })

  it('logout flow clears state', async () => {
    const store = useAuthStore()
    store.user = { id: '1', username: 'admin', displayName: 'Admin', roles: [] }
    expect(store.isAuthenticated).toBe(true)

    const fakeRouter = { getRoutes: () => [], addRoute: () => {}, removeRoute: () => {} } as any
    await store.logout(fakeRouter)

    expect(store.isAuthenticated).toBe(false)
    expect(store.user).toBeNull()
    expect(storage.remove).toHaveBeenCalled()
  })

  it('hasAnyRole correctly checks roles', () => {
    const store = useAuthStore()
    store.user = { id: '1', username: 'admin', displayName: 'Admin', roles: ['ADMIN', 'EDITOR'] }

    expect(store.hasAnyRole(['ADMIN'])).toBe(true)
    expect(store.hasAnyRole(['EDITOR'])).toBe(true)
    expect(store.hasAnyRole(['ADMIN', 'GUEST'])).toBe(true)
    expect(store.hasAnyRole(['GUEST'])).toBe(false)
    expect(store.hasAnyRole([])).toBe(true) // Empty required roles passes
  })
})
