import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import {
  clearAuthState,
  clearLogoutCredentials,
  getAuthSessionEpoch,
  getAuthToken,
  refreshAuthSession,
  replaceAuthSession,
  runAuthCookieTransaction,
  setAuthRefreshHandler,
  setAuthToken
} from '@/core/api'
import { authApi } from '@/modules/auth/api'
import { useAuthStore } from '@/modules/auth/store'
import { registerRouterGuards } from '@/core/router/guards'
import { useTabStore } from '@/core/store/tabs'
import {
  hasDynamicRoutes,
  hasPendingRouteRemovals,
  isDynamicRouteRegistered,
  resetDynamicRoutes
} from '@/core/router/dynamic'
import { storage } from '@/shared/utils'

vi.mock('@/modules/auth/api', () => ({
  authApi: {
    login: vi.fn(),
    refresh: vi.fn(),
    me: vi.fn(),
    logout: vi.fn(),
    fetchMenus: vi.fn()
  }
}))

vi.mock('@/shared/utils', () => ({
  storage: {
    get: vi.fn(),
    set: vi.fn(),
    remove: vi.fn()
  }
}))

vi.mock('@/core/api', () => ({
  clearAuthState: vi.fn(),
  clearLogoutCredentials: vi.fn(),
  getAuthSessionEpoch: vi.fn().mockReturnValue(0),
  getAuthToken: vi.fn(),
  refreshAuthSession: vi.fn(),
  replaceAuthSession: vi.fn(),
  runAuthCookieTransaction: vi.fn((_operation: string, task: () => Promise<unknown>) =>
    Promise.resolve().then(task)
  ),
  setAuthRefreshHandler: vi.fn(),
  setAuthToken: vi.fn()
}))

const mockUser = {
  id: '1',
  username: 'admin',
  displayName: 'Admin User',
  roles: ['SUPER_ADMIN']
}

function createRouterStub(): Router {
  return {
    addRoute: vi.fn(),
    getRoutes: vi.fn().mockReturnValue([]),
    hasRoute: vi.fn().mockReturnValue(false),
    removeRoute: vi.fn(),
    replace: vi.fn().mockResolvedValue(undefined)
  } as unknown as Router
}

describe('Auth Store', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(storage.get).mockReturnValue(null)
    vi.mocked(storage.set).mockReturnValue(true)
    vi.mocked(getAuthSessionEpoch).mockReturnValue(0)
    vi.mocked(getAuthToken).mockReturnValue(null)
    vi.mocked(refreshAuthSession).mockResolvedValue(false)
    vi.mocked(runAuthCookieTransaction).mockImplementation((_operation, task) =>
      Promise.resolve().then(task)
    )
    vi.mocked(authApi.fetchMenus).mockResolvedValue([])
    vi.mocked(authApi.logout).mockResolvedValue()
    document.cookie = 'koi_logout_intent=; Max-Age=0; Path=/'
    setActivePinia(createPinia())
  })

  it('requires both a user and an in-memory access token', () => {
    const store = useAuthStore()

    expect(store.isAuthenticated).toBe(false)
    expect(store.user).toBeNull()
    expect(store.accessToken).toBeNull()
    expect(setAuthRefreshHandler).toHaveBeenCalledOnce()
    expect(setAuthRefreshHandler).toHaveBeenCalledWith(expect.any(Function), expect.any(Function))
  })

  it('persists generated login data without storing credentials', async () => {
    const store = useAuthStore()
    vi.mocked(authApi.login).mockResolvedValueOnce({
      accessToken: 'memory-token',
      expiresAt: '2030-01-01T00:00:00Z',
      user: mockUser
    })

    await store.login({ username: 'admin', password: '123' }, createRouterStub())

    expect(store.isAuthenticated).toBe(true)
    expect(store.user).toEqual(mockUser)
    expect(store.accessToken).toBe('memory-token')
    expect(replaceAuthSession).toHaveBeenCalledWith('memory-token')
    expect(clearAuthState).not.toHaveBeenCalled()
    expect(storage.set).toHaveBeenCalledWith('auth:user', mockUser)
    expect(storage.set).not.toHaveBeenCalledWith(
      expect.stringContaining('token'),
      expect.anything()
    )
  })

  it('keeps the existing session when a new login attempt fails', async () => {
    const store = useAuthStore()
    vi.mocked(authApi.login).mockResolvedValueOnce({
      accessToken: 'memory-token',
      expiresAt: '2030-01-01T00:00:00Z',
      user: mockUser
    })
    await store.login({ username: 'admin', password: '123' }, createRouterStub())
    expect(store.isAuthenticated).toBe(true)

    vi.clearAllMocks()
    vi.mocked(authApi.login).mockRejectedValueOnce(new Error('network down'))

    await expect(
      store.login({ username: 'admin', password: 'wrong' }, createRouterStub())
    ).rejects.toThrow('network down')

    expect(store.isAuthenticated).toBe(true)
    expect(store.user).toEqual(mockUser)
    expect(store.accessToken).toBe('memory-token')
    expect(replaceAuthSession).not.toHaveBeenCalled()
    expect(clearAuthState).not.toHaveBeenCalled()
    expect(storage.remove).not.toHaveBeenCalledWith('auth:user')
  })

  it('does not reuse a previous principal menu cache after login', async () => {
    const previousMenus = [
      {
        path: 'admin-only',
        name: 'admin-only',
        title: 'Admin only'
      }
    ]
    vi.mocked(storage.get).mockImplementation((key: string) => {
      if (key === 'auth:user') return { ...mockUser, id: 'previous-user' }
      if (key === 'auth:menus:principal') return 'previous-user:SUPER_ADMIN'
      if (key === 'auth:menus') return previousMenus
      return null
    })
    vi.mocked(authApi.login).mockResolvedValueOnce({
      accessToken: 'new-token',
      expiresAt: '2030-01-01T00:00:00Z',
      user: { ...mockUser, id: 'new-user', roles: ['USER'] }
    })
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ])
    const store = useAuthStore()

    const router = createRouterStub()
    await store.login({ username: 'new-user', password: '123' }, router)

    expect(authApi.fetchMenus).not.toHaveBeenCalled()
    expect(store.rawMenus).toEqual([])

    await store.loadDynamicRoutes(router)

    expect(authApi.fetchMenus).toHaveBeenCalledOnce()
    expect(store.rawMenus).toEqual([
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ])
  })

  it('restores a cold browser session through the injected refresh flow', async () => {
    vi.mocked(getAuthToken)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce(null)
      .mockReturnValue('rotated-token')
    vi.mocked(refreshAuthSession).mockResolvedValueOnce(true)
    vi.mocked(authApi.me).mockResolvedValueOnce(mockUser)
    const store = useAuthStore()

    await expect(store.restoreSession(createRouterStub())).resolves.toBe(true)

    expect(refreshAuthSession).toHaveBeenCalledOnce()
    expect(authApi.me).toHaveBeenCalledOnce()
    expect(store.accessToken).toBe('rotated-token')
    expect(store.user).toEqual(mockUser)
    expect(store.isAuthenticated).toBe(true)
  })

  it('shares one cold-session restore result across concurrent callers', async () => {
    let resolveProfile: ((profile: typeof mockUser) => void) | undefined
    vi.mocked(getAuthToken).mockReturnValue('memory-token')
    vi.mocked(authApi.me).mockImplementationOnce(
      () => new Promise((resolve) => (resolveProfile = resolve))
    )
    const store = useAuthStore()
    const router = createRouterStub()

    const first = store.restoreSession(router)
    const second = store.restoreSession(router)
    expect(authApi.me).toHaveBeenCalledOnce()

    resolveProfile?.(mockUser)
    await expect(Promise.all([first, second])).resolves.toEqual([true, true])
    expect(authApi.me).toHaveBeenCalledOnce()
    expect(store.isAuthenticated).toBe(true)
  })

  it('refreshes menus from the server when restoring a cold session', async () => {
    const cachedMenus = [
      {
        path: 'stale',
        name: 'stale',
        title: 'Stale',
        component: 'dashboard/views/DashboardView'
      }
    ]
    const freshMenus = [
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ]
    vi.mocked(storage.get).mockImplementation((key: string) => {
      if (key === 'auth:user') return mockUser
      if (key === 'auth:menus:principal') return '1:SUPER_ADMIN'
      if (key === 'auth:menus') return cachedMenus
      return null
    })
    vi.mocked(getAuthToken).mockReturnValue('memory-token')
    vi.mocked(authApi.me).mockResolvedValueOnce(mockUser)
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce(freshMenus)
    const store = useAuthStore()
    const router = createRouterStub()

    const restored = await store.restoreSession(router)

    expect(restored).toBe(true)
    expect(authApi.fetchMenus).not.toHaveBeenCalled()

    await store.loadDynamicRoutes(router, restored)

    expect(authApi.fetchMenus).toHaveBeenCalledOnce()
    expect(store.rawMenus).toEqual(freshMenus)
  })

  it('shares one menu request across concurrent dynamic route loads', async () => {
    let resolveMenus:
      | ((menus: Array<{ path: string; name: string; title: string; component: string }>) => void)
      | undefined
    vi.mocked(authApi.fetchMenus).mockImplementationOnce(
      () => new Promise((resolve) => (resolveMenus = resolve))
    )
    const store = useAuthStore()
    const router = createRouterStub()
    store.user = mockUser
    store.accessToken = 'memory-token'

    const first = store.loadDynamicRoutes(router)
    const second = store.loadDynamicRoutes(router)

    expect(authApi.fetchMenus).toHaveBeenCalledOnce()
    const menus = [
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ]
    resolveMenus?.(menus)
    await expect(Promise.all([first, second])).resolves.toEqual([undefined, undefined])

    expect(store.rawMenus).toEqual(menus)
    expect(router.addRoute).toHaveBeenCalledOnce()
  })

  it('fails authorization bootstrap when the menu response has no executable routes', async () => {
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      { path: 'broken', name: 'broken', title: 'Broken' } as never
    ])
    const store = useAuthStore()
    store.user = mockUser
    store.accessToken = 'memory-token'

    await expect(store.loadDynamicRoutes(createRouterStub())).rejects.toThrow(
      'Authorization menu contains no executable routes.'
    )

    expect(store.rawMenus).toEqual([])
    expect(storage.set).not.toHaveBeenCalledWith('auth:menus', expect.anything())
  })

  it('rejects a stale menu response after the same principal starts a new session epoch', async () => {
    let epoch = 0
    let resolveStaleMenus:
      | ((menus: Array<{ path: string; name: string; title: string; component: string }>) => void)
      | undefined
    vi.mocked(getAuthSessionEpoch).mockImplementation(() => epoch)
    vi.mocked(clearAuthState).mockImplementation(() => {
      epoch += 1
    })
    vi.mocked(replaceAuthSession).mockImplementation(() => {
      epoch += 1
    })
    vi.mocked(authApi.login).mockResolvedValue({
      accessToken: 'same-user-token',
      expiresAt: '2030-01-01T00:00:00Z',
      user: mockUser
    })
    vi.mocked(authApi.fetchMenus).mockImplementationOnce(
      () => new Promise((resolve) => (resolveStaleMenus = resolve))
    )
    const store = useAuthStore()
    const router = createRouterStub()

    await store.login({ username: 'admin', password: '123' }, router)
    const staleLoad = store.loadDynamicRoutes(router)
    await vi.waitFor(() => expect(authApi.fetchMenus).toHaveBeenCalledOnce())

    await store.logout(router)
    await store.login({ username: 'admin', password: '123' }, router)
    resolveStaleMenus?.([
      {
        path: 'stale',
        name: 'stale',
        title: 'Stale',
        component: 'dashboard/views/DashboardView'
      }
    ])
    await staleLoad

    expect(store.rawMenus).toEqual([])
    expect(router.addRoute).not.toHaveBeenCalled()

    const freshMenus = [
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ]
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce(freshMenus)
    await store.loadDynamicRoutes(router)

    expect(store.rawMenus).toEqual(freshMenus)
    expect(authApi.fetchMenus).toHaveBeenCalledTimes(2)
  })

  it('does not let a stale restore response overwrite a newer session epoch', async () => {
    let epoch = 0
    let resolveProfile: ((profile: typeof mockUser) => void) | undefined
    vi.mocked(getAuthSessionEpoch).mockImplementation(() => epoch)
    vi.mocked(getAuthToken).mockReturnValue('session-a-token')
    vi.mocked(authApi.me).mockImplementationOnce(
      () => new Promise((resolve) => (resolveProfile = resolve))
    )
    const store = useAuthStore()

    const restore = store.restoreSession(createRouterStub())
    await vi.waitFor(() => expect(authApi.me).toHaveBeenCalledOnce())
    epoch = 1
    resolveProfile?.(mockUser)
    await restore

    expect(store.user).toBeNull()
    expect(storage.set).not.toHaveBeenCalledWith('auth:user', mockUser)
  })

  it('does not let a failed restore refresh clear a newer login', async () => {
    let epoch = 0
    let finishRefresh: ((success: boolean) => void) | undefined
    vi.mocked(getAuthSessionEpoch).mockImplementation(() => epoch)
    vi.mocked(clearAuthState).mockImplementation(() => {
      epoch += 1
    })
    vi.mocked(replaceAuthSession).mockImplementation(() => {
      epoch += 1
    })
    vi.mocked(getAuthToken).mockReturnValue(null)
    vi.mocked(refreshAuthSession).mockImplementationOnce(
      () => new Promise<boolean>((resolve) => (finishRefresh = resolve))
    )
    vi.mocked(authApi.login).mockResolvedValueOnce({
      accessToken: 'new-session-token',
      expiresAt: '2030-01-01T00:00:00Z',
      user: { ...mockUser, id: 'new-session' }
    })
    const store = useAuthStore()
    const router = createRouterStub()

    const restore = store.restoreSession(router)
    await vi.waitFor(() => expect(refreshAuthSession).toHaveBeenCalledOnce())
    await expect(store.login({ username: 'new-session', password: '123' }, router)).resolves.toBe(
      true
    )
    finishRefresh?.(false)
    await restore

    expect(store.user?.id).toBe('new-session')
    expect(store.accessToken).toBe('new-session-token')
    expect(storage.set).toHaveBeenCalledWith(
      'auth:user',
      expect.objectContaining({ id: 'new-session' })
    )
  })

  it('registers a refresh handler that persists the rotated session', async () => {
    const store = useAuthStore()
    vi.mocked(authApi.refresh).mockResolvedValueOnce({
      accessToken: 'rotated-token',
      expiresAt: '2030-01-01T00:10:00Z',
      user: mockUser
    })
    const handler = vi.mocked(setAuthRefreshHandler).mock.calls[0]?.[0]

    await expect(handler?.()).resolves.toBe(true)

    expect(store.accessToken).toBe('rotated-token')
    expect(setAuthToken).toHaveBeenCalledWith('rotated-token')
  })

  it('leaves final invalidation to the HTTP client when refresh fails', async () => {
    useAuthStore()
    vi.mocked(authApi.refresh).mockRejectedValueOnce(new Error('offline'))
    const handler = vi.mocked(setAuthRefreshHandler).mock.calls[0]?.[0]

    await expect(handler?.()).resolves.toBe(false)

    expect(clearAuthState).not.toHaveBeenCalled()
  })

  it('registers a complete invalidation handler for final 401 responses', () => {
    const store = useAuthStore()
    const tabs = useTabStore()
    store.user = mockUser
    store.accessToken = 'memory-token'
    store.rawMenus = [
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ]
    tabs.tabs.push({
      key: '/dashboard',
      title: 'Dashboard',
      name: 'dyn:dashboard',
      path: '/dashboard',
      closable: false
    })

    const invalidate = vi.mocked(setAuthRefreshHandler).mock.calls[0]?.[1]
    invalidate?.()

    expect(store.user).toBeNull()
    expect(store.accessToken).toBeNull()
    expect(store.rawMenus).toEqual([])
    expect(tabs.tabs).toEqual([])
    expect(storage.remove).toHaveBeenCalledWith('auth:user')
    expect(storage.remove).toHaveBeenCalledWith('auth:menus')
  })

  it('completes visible session cleanup when dynamic route removal throws', async () => {
    const router = createRouterStub()
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ])
    vi.mocked(router.hasRoute).mockReturnValue(true)
    vi.mocked(router.removeRoute).mockImplementation(() => {
      throw new Error('router cleanup failed')
    })
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const store = useAuthStore()
    const tabs = useTabStore()
    store.user = mockUser
    store.accessToken = 'memory-token'
    await store.loadDynamicRoutes(router)
    tabs.tabs.push({
      key: '/dashboard',
      title: 'Dashboard',
      name: 'dyn:dashboard',
      path: '/dashboard',
      closable: false
    })

    const invalidate = vi.mocked(setAuthRefreshHandler).mock.calls[0]?.[1]
    expect(() => invalidate?.()).not.toThrow()

    expect(store.user).toBeNull()
    expect(store.accessToken).toBeNull()
    expect(store.rawMenus).toEqual([])
    expect(tabs.tabs).toEqual([])
    expect(storage.remove).toHaveBeenCalledWith('auth:user')
    expect(storage.remove).toHaveBeenCalledWith('auth:menus')
    // 当前授权立即失效（fail-closed）；移除失败的记录隔离保留，可追踪、可重试。
    expect(hasDynamicRoutes(router)).toBe(false)
    expect(hasPendingRouteRemovals(router)).toBe(true)
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('dynamic routes'),
      expect.any(Error)
    )

    // Router 恢复后重试清理，隔离集合随之彻底清空。
    vi.mocked(router.removeRoute).mockImplementation(() => undefined)
    resetDynamicRoutes(router)
    expect(hasPendingRouteRemovals(router)).toBe(false)
    errorSpy.mockRestore()
  })

  it('shares one in-flight forced menu reload across concurrent cold navigations', async () => {
    let resolveMenus: ((menus: never) => void) | undefined
    vi.mocked(authApi.fetchMenus).mockImplementationOnce(
      () => new Promise((resolve) => (resolveMenus = resolve))
    )
    const store = useAuthStore()
    const router = createRouterStub()
    store.user = mockUser
    store.accessToken = 'memory-token'

    const first = store.loadDynamicRoutes(router, true)
    const second = store.loadDynamicRoutes(router, true)
    resolveMenus?.([
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ] as never)
    await Promise.all([first, second])

    expect(authApi.fetchMenus).toHaveBeenCalledTimes(1)
    expect(store.rawMenus).toHaveLength(1)
    expect(store.landingRouteName).toBe('dyn:dashboard')
  })

  it('does not clear the previous authorization state when a forced reload fails', async () => {
    const router = createRouterStub()
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ])
    const store = useAuthStore()
    store.user = mockUser
    store.accessToken = 'memory-token'
    await store.loadDynamicRoutes(router)
    expect(store.rawMenus).toHaveLength(1)

    vi.mocked(authApi.fetchMenus).mockRejectedValueOnce(new Error('menus unavailable'))

    await expect(store.loadDynamicRoutes(router, true)).rejects.toThrow('menus unavailable')
    // 强制刷新失败不得先清空旧菜单与注册路由，旧授权状态保持可用。
    expect(store.rawMenus).toHaveLength(1)
    expect(hasDynamicRoutes(router)).toBe(true)
    expect(store.landingRouteName).toBe('dyn:dashboard')
  })

  it('restores the previous route tree when replacing it with new menus fails', async () => {
    const router = createRouterStub()
    vi.mocked(router.addRoute).mockImplementation(() => vi.fn())
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ])
    const store = useAuthStore()
    store.user = mockUser
    store.accessToken = 'memory-token'
    await store.loadDynamicRoutes(router)
    expect(store.landingRouteName).toBe('dyn:dashboard')

    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      {
        path: 'system',
        name: 'system',
        title: 'System',
        component: 'system/views/UserListView'
      }
    ])
    vi.mocked(router.addRoute).mockImplementationOnce(() => {
      throw new Error('router add failed')
    })

    await expect(store.loadDynamicRoutes(router, true)).rejects.toThrow('router add failed')
    // 新树注册失败时回滚旧树，Router 与菜单、landing 保持一致。
    expect(isDynamicRouteRegistered(router, 'dyn:dashboard')).toBe(true)
    expect(isDynamicRouteRegistered(router, 'dyn:system')).toBe(false)
    expect(store.rawMenus).toEqual([
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ])
    expect(store.landingRouteName).toBe('dyn:dashboard')
  })

  it('restores the previous route tree when unloading it fails partway', async () => {
    const router = createRouterStub()
    vi.mocked(router.addRoute).mockImplementation(() => vi.fn())
    vi.mocked(router.hasRoute).mockReturnValue(true)
    const previousMenus = [
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      },
      {
        path: 'audit',
        name: 'audit',
        title: 'Audit',
        component: 'dashboard/views/DashboardView'
      }
    ]
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce(previousMenus)
    const store = useAuthStore()
    store.user = mockUser
    store.accessToken = 'memory-token'
    await store.loadDynamicRoutes(router)

    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      {
        path: 'system',
        name: 'system',
        title: 'System',
        component: 'system/views/UserListView'
      }
    ])
    vi.mocked(router.removeRoute)
      .mockImplementationOnce(() => undefined)
      .mockImplementationOnce(() => {
        throw new Error('router removal failed')
      })
      .mockImplementation(() => undefined)

    await expect(store.loadDynamicRoutes(router, true)).rejects.toThrow(
      'Failed to remove 1 dynamic route(s)'
    )

    // 失败的旧路由先进入隔离，再清理并与已卸载的同伴一起完整恢复。
    expect(router.removeRoute).toHaveBeenCalledTimes(3)
    expect(hasPendingRouteRemovals(router)).toBe(false)
    expect(isDynamicRouteRegistered(router, 'dyn:dashboard')).toBe(true)
    expect(isDynamicRouteRegistered(router, 'dyn:audit')).toBe(true)
    expect(isDynamicRouteRegistered(router, 'dyn:system')).toBe(false)
    expect(store.rawMenus).toEqual(previousMenus)
    expect(store.landingRouteName).toBe('dyn:dashboard')
  })

  it('clears cached authorization descriptors when the previous tree cannot be restored', async () => {
    const router = createRouterStub()
    vi.mocked(router.addRoute).mockImplementation(() => vi.fn())
    vi.mocked(router.hasRoute).mockReturnValue(true)
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ])
    const store = useAuthStore()
    const tabs = useTabStore()
    store.user = mockUser
    store.accessToken = 'memory-token'
    await store.loadDynamicRoutes(router)
    tabs.addTab({
      fullPath: '/dashboard',
      path: '/dashboard',
      name: 'dyn:dashboard',
      meta: { title: 'Dashboard' },
      query: {}
    } as never)

    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      {
        path: 'system',
        name: 'system',
        title: 'System',
        component: 'system/views/UserListView'
      }
    ])
    vi.mocked(storage.remove).mockClear()
    vi.mocked(router.removeRoute).mockImplementation(() => {
      throw new Error('router removal failed')
    })

    await expect(store.loadDynamicRoutes(router, true)).rejects.toThrow(
      'Failed to replace dynamic routes and restore the previous tree'
    )

    expect(hasDynamicRoutes(router)).toBe(false)
    expect(hasPendingRouteRemovals(router)).toBe(true)
    expect(store.rawMenus).toEqual([])
    expect(store.landingRouteName).toBeNull()
    expect(tabs.tabs).toEqual([])
    expect(storage.remove).toHaveBeenCalledTimes(2)
    expect(storage.remove).toHaveBeenCalledWith('auth:menus')
    expect(storage.remove).toHaveBeenCalledWith('auth:menus:principal')

    // 描述已清空，下一次普通重试必须重新请求菜单，而不能从旧缓存恢复。
    vi.mocked(router.removeRoute).mockImplementation(() => undefined)
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      {
        path: 'system',
        name: 'system',
        title: 'System',
        component: 'system/views/UserListView'
      }
    ])
    await store.loadDynamicRoutes(router)
    expect(authApi.fetchMenus).toHaveBeenCalledTimes(3)
    expect(isDynamicRouteRegistered(router, 'dyn:system')).toBe(true)
  })

  it('serializes a forced reload behind an in-flight normal load', async () => {
    let resolveFirst: ((menus: never) => void) | undefined
    const firstMenus = [
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ]
    const secondMenus = [
      {
        path: 'system',
        name: 'system',
        title: 'System',
        component: 'system/views/UserListView'
      }
    ]
    vi.mocked(authApi.fetchMenus)
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce(secondMenus as never)
    const store = useAuthStore()
    const router = createRouterStub()
    store.user = mockUser
    store.accessToken = 'memory-token'

    const normal = store.loadDynamicRoutes(router)
    const forced = store.loadDynamicRoutes(router, true)
    resolveFirst?.(firstMenus as never)
    await Promise.all([normal, forced])

    // 普通加载与强制加载不得并发提交；强制加载排队后重新拉取并覆盖。
    expect(authApi.fetchMenus).toHaveBeenCalledTimes(2)
    expect(store.rawMenus).toEqual(secondMenus)
    expect(store.landingRouteName).toBe('dyn:system')
  })

  it('fails authorization bootstrap when no visible landing route exists', async () => {
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      {
        path: 'audit',
        name: 'audit',
        title: 'Audit',
        component: 'dashboard/views/DashboardView',
        hidden: true
      }
    ] as never)
    const store = useAuthStore()
    const router = createRouterStub()
    store.user = mockUser
    store.accessToken = 'memory-token'

    await expect(store.loadDynamicRoutes(router)).rejects.toThrow('no visible landing route')
    expect(hasDynamicRoutes(router)).toBe(false)
    expect(store.landingRouteName).toBeNull()
  })

  it('does not let quarantined routes short-circuit a new session menu load', async () => {
    const router = createRouterStub()
    vi.mocked(router.addRoute).mockImplementation(() => vi.fn())
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ])
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const store = useAuthStore()
    store.user = mockUser
    store.accessToken = 'memory-token'
    await store.loadDynamicRoutes(router)

    // 会话失效时 removeRoute 失败：残留路由被隔离，不再属于当前授权。
    vi.mocked(router.hasRoute).mockReturnValue(true)
    vi.mocked(router.removeRoute).mockImplementationOnce(() => {
      throw new Error('removal failed')
    })
    const invalidate = vi.mocked(setAuthRefreshHandler).mock.calls[0]?.[1]
    invalidate?.()
    expect(hasDynamicRoutes(router)).toBe(false)
    expect(hasPendingRouteRemovals(router)).toBe(true)

    // 新会话加载菜单不被残留路由短路：先清理隔离路由，再注册新树。
    store.user = { ...mockUser, id: 'new-user' }
    store.accessToken = 'new-token'
    vi.mocked(router.removeRoute).mockImplementation(() => undefined)
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      {
        path: 'system',
        name: 'system',
        title: 'System',
        component: 'system/views/UserListView'
      }
    ])
    await store.loadDynamicRoutes(router)

    expect(authApi.fetchMenus).toHaveBeenCalledTimes(2)
    expect(hasPendingRouteRemovals(router)).toBe(false)
    expect(isDynamicRouteRegistered(router, 'dyn:system')).toBe(true)
    expect(isDynamicRouteRegistered(router, 'dyn:dashboard')).toBe(false)
    errorSpy.mockRestore()
  })

  it('keeps a failed-removal high-privilege URL unreachable after switching to a lower-privilege session', async () => {
    const EmptyView = { template: '<div />' }
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'layout-root', component: EmptyView, children: [] },
        {
          path: '/login',
          name: 'login',
          component: EmptyView,
          meta: { requiresAuth: false }
        },
        {
          path: '/503',
          name: 'authorization-unavailable',
          component: EmptyView,
          meta: { requiresAuth: true, skipAuthorizationBootstrap: true }
        },
        { path: '/:pathMatch(.*)*', name: 'not-found', component: EmptyView }
      ]
    })
    const store = useAuthStore()
    store.user = mockUser
    store.accessToken = 'high-privilege-token'
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      {
        path: 'admin',
        name: 'admin',
        title: 'Admin',
        component: 'system/views/RoleListView'
      }
    ])
    registerRouterGuards(router)

    await store.loadDynamicRoutes(router)
    await router.push('/admin')
    expect(router.currentRoute.value.name).toBe('dyn:admin')

    const realRemoveRoute = router.removeRoute.bind(router)
    vi.spyOn(router, 'removeRoute')
      .mockImplementationOnce(() => {
        throw new Error('transient router removal failure')
      })
      .mockImplementation(realRemoveRoute)
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const invalidate = vi.mocked(setAuthRefreshHandler).mock.calls[0]?.[1]
    invalidate?.()

    // 物理记录暂时仍在，但已从 active 授权中隔离。
    expect(router.resolve('/admin').name).toBe('dyn:admin')
    expect(isDynamicRouteRegistered(router, 'dyn:admin')).toBe(false)
    expect(hasPendingRouteRemovals(router)).toBe(true)

    store.user = { ...mockUser, id: '2', roles: ['USER'] }
    store.accessToken = 'low-privilege-token'
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ])
    await store.loadDynamicRoutes(router)

    expect(hasPendingRouteRemovals(router)).toBe(false)
    expect(isDynamicRouteRegistered(router, 'dyn:dashboard')).toBe(true)
    expect(isDynamicRouteRegistered(router, 'dyn:admin')).toBe(false)

    await router.replace('/admin')
    expect(router.currentRoute.value.name).toBe('not-found')
    await router.replace('/dashboard')
    expect(router.currentRoute.value.name).toBe('dyn:dashboard')
    errorSpy.mockRestore()
  })

  it('rejects an overlapping login before issuing a second Cookie-mutating request', async () => {
    let resolveFirst: ((value: never) => void) | undefined
    vi.mocked(authApi.login).mockImplementationOnce(
      () => new Promise((resolve) => (resolveFirst = resolve))
    )
    const store = useAuthStore()
    const router = createRouterStub()

    const first = store.login({ username: 'first', password: '123' }, router)
    const second = store.login({ username: 'second', password: '123' }, router)
    await expect(second).resolves.toBe(false)
    expect(authApi.login).toHaveBeenCalledOnce()

    resolveFirst?.({
      accessToken: 'first-token',
      expiresAt: '2030-01-01T00:00:00Z',
      user: { ...mockUser, id: 'first', username: 'first' }
    } as never)
    await expect(first).resolves.toBe(true)

    expect(store.accessToken).toBe('first-token')
    expect(store.user?.id).toBe('first')
  })

  it('suppresses a stale login failure after another tab starts logout', async () => {
    let rejectLogin: ((reason: Error) => void) | undefined
    vi.mocked(authApi.login).mockImplementationOnce(
      () => new Promise((_resolve, reject) => (rejectLogin = reject))
    )
    const store = useAuthStore()
    const login = store.login({ username: 'admin', password: '123' }, createRouterStub())

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'app:auth:logout-intent',
        newValue: 'true'
      })
    )
    rejectLogin?.(new Error('stale failure'))

    await expect(login).resolves.toBe(false)
    expect(store.isAuthenticated).toBe(false)
  })

  it('clears local state even when remote logout fails', async () => {
    const store = useAuthStore()
    const tabs = useTabStore()
    store.user = mockUser
    store.accessToken = 'memory-token'
    tabs.tabs.push({
      key: '/dashboard',
      title: 'Dashboard',
      name: 'dyn:dashboard',
      path: '/dashboard',
      closable: false
    })
    vi.mocked(authApi.logout).mockRejectedValueOnce(new Error('offline'))

    await store.logout(createRouterStub())

    expect(store.isAuthenticated).toBe(false)
    expect(store.user).toBeNull()
    expect(store.accessToken).toBeNull()
    expect(clearAuthState).toHaveBeenCalledOnce()
    expect(clearLogoutCredentials).toHaveBeenCalledOnce()
    expect(storage.remove).toHaveBeenCalledWith('auth:user')
    expect(storage.remove).toHaveBeenCalledWith('auth:menus')
    expect(tabs.tabs).toEqual([])
    expect(storage.set).toHaveBeenCalledWith('auth:logout-intent', true)
  })

  it('invalidates visible authorization and disables refresh as soon as logout starts', async () => {
    let enterTransaction: (() => void) | undefined
    vi.mocked(runAuthCookieTransaction).mockImplementationOnce(
      (_operation, task) =>
        new Promise<void>((resolve) => {
          enterTransaction = () => {
            void task().then(
              () => resolve(),
              () => resolve()
            )
          }
        })
    )
    const store = useAuthStore()
    const router = createRouterStub()
    store.user = mockUser
    store.accessToken = 'memory-token'

    const logout = store.logout(router)

    expect(store.isAuthenticated).toBe(false)
    expect(store.user).toBeNull()
    expect(store.accessToken).toBeNull()
    expect(setAuthRefreshHandler).toHaveBeenLastCalledWith(null)
    expect(clearAuthState).toHaveBeenCalledWith({ preserveLogoutCredentials: true })
    expect(authApi.logout).not.toHaveBeenCalled()
    expect(clearLogoutCredentials).not.toHaveBeenCalled()

    enterTransaction?.()
    await logout
    expect(authApi.logout).toHaveBeenCalledOnce()
    expect(clearAuthState).toHaveBeenCalledOnce()
    expect(clearLogoutCredentials).toHaveBeenCalledOnce()
  })

  it('still logs out locally without sending an unlocked request when Web Locks is unavailable', async () => {
    vi.mocked(runAuthCookieTransaction).mockImplementationOnce(() => {
      throw new Error('Authentication Cookie transaction requires the Web Locks API.')
    })
    const store = useAuthStore()
    store.user = mockUser
    store.accessToken = 'memory-token'

    await expect(store.logout(createRouterStub())).resolves.toBeUndefined()

    expect(store.isAuthenticated).toBe(false)
    expect(clearAuthState).toHaveBeenCalledWith({ preserveLogoutCredentials: true })
    expect(authApi.logout).not.toHaveBeenCalled()
    expect(clearLogoutCredentials).toHaveBeenCalledOnce()
  })

  it('blocks cold-session refresh after logout intent until an explicit login succeeds', async () => {
    vi.mocked(storage.get).mockImplementation((key: string) =>
      key === 'auth:logout-intent' ? true : null
    )
    const store = useAuthStore()
    const router = createRouterStub()

    await expect(store.restoreSession(router)).resolves.toBe(false)
    await expect(store.restoreSession(router)).resolves.toBe(false)

    expect(refreshAuthSession).not.toHaveBeenCalled()
    expect(authApi.me).not.toHaveBeenCalled()

    vi.mocked(authApi.login).mockResolvedValueOnce({
      accessToken: 'new-token',
      expiresAt: '2030-01-01T00:00:00Z',
      user: mockUser
    })
    await expect(store.login({ username: 'admin', password: '123' }, router)).resolves.toBe(true)
    expect(storage.remove).toHaveBeenCalledWith('auth:logout-intent')
    expect(setAuthRefreshHandler).toHaveBeenLastCalledWith(
      expect.any(Function),
      expect.any(Function)
    )

    vi.mocked(authApi.me).mockResolvedValueOnce(mockUser)
    vi.mocked(getAuthToken).mockReturnValue('new-token')
    await expect(store.restoreSession(router)).resolves.toBe(true)
    expect(authApi.me).toHaveBeenCalledOnce()
  })

  it('falls back to a verified cookie marker when logout intent storage fails', async () => {
    vi.mocked(storage.set).mockImplementation((key: string) => key !== 'auth:logout-intent')
    vi.mocked(authApi.logout).mockRejectedValueOnce(new Error('offline'))
    const store = useAuthStore()

    await store.logout(createRouterStub())

    expect(document.cookie).toContain('koi_logout_intent=1')
    vi.mocked(storage.get).mockReturnValue(null)
    vi.mocked(refreshAuthSession).mockClear()
    setActivePinia(createPinia())
    const reloadedStore = useAuthStore()
    await reloadedStore.restoreSession(createRouterStub())
    expect(refreshAuthSession).not.toHaveBeenCalled()
  })

  it('still clears the session when the browser rejects logout intent Cookie writes', async () => {
    const cookieSetter = vi.spyOn(document, 'cookie', 'set').mockImplementation(() => {
      throw new DOMException('Cookie writes disabled', 'SecurityError')
    })
    const store = useAuthStore()
    store.user = mockUser
    store.accessToken = 'memory-token'

    await expect(store.logout(createRouterStub())).resolves.toBeUndefined()

    expect(store.user).toBeNull()
    expect(store.accessToken).toBeNull()
    expect(clearAuthState).toHaveBeenCalledWith({ preserveLogoutCredentials: true })
    expect(clearLogoutCredentials).toHaveBeenCalledOnce()
    cookieSetter.mockRestore()
  })

  it('invalidates and redirects an open tab when another tab records logout intent', async () => {
    const router = createRouterStub()
    const store = useAuthStore()
    store.user = mockUser
    store.accessToken = 'memory-token'
    vi.mocked(authApi.fetchMenus).mockResolvedValueOnce([
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ])
    await store.loadDynamicRoutes(router)

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'app:auth:logout-intent',
        newValue: 'true'
      })
    )

    expect(store.user).toBeNull()
    expect(store.accessToken).toBeNull()
    expect(setAuthRefreshHandler).toHaveBeenLastCalledWith(null)
    expect(clearAuthState).toHaveBeenCalledWith({ preserveSharedCSRF: true })
    expect(router.replace).toHaveBeenCalledWith({ name: 'login' })
  })

  it('checks role intersections', () => {
    const store = useAuthStore()
    store.user = { ...mockUser, roles: ['ADMIN', 'EDITOR'] }

    expect(store.hasAnyRole(['ADMIN'])).toBe(true)
    expect(store.hasAnyRole(['ADMIN', 'GUEST'])).toBe(true)
    expect(store.hasAnyRole(['GUEST'])).toBe(false)
    expect(store.hasAnyRole([])).toBe(true)
  })
})
