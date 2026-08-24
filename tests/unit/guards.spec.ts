import { beforeEach, describe, expect, it, vi } from 'vitest'
import { registerRouterGuards } from '@/core/router/guards'
import { addDynamicRoutes } from '@/core/router/dynamic'
import type { NavigationGuard, RouteLocationNormalized, RouteRecordRaw, Router } from 'vue-router'

const mockAuthStore = {
  isAuthenticated: false,
  hasAnyRole: vi.fn().mockReturnValue(true),
  restoreSession: vi.fn(),
  loadDynamicRoutes: vi.fn(),
  landingRouteName: 'dyn:dashboard' as string | null
}

vi.mock('@/modules/auth/store', () => ({
  useAuthStore: () => mockAuthStore
}))

const from = {} as RouteLocationNormalized
let beforeEachGuard: NavigationGuard
let router: Router

describe('Router Guards', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuthStore.isAuthenticated = false
    mockAuthStore.hasAnyRole.mockReturnValue(true)
    mockAuthStore.restoreSession.mockResolvedValue(false)
    mockAuthStore.loadDynamicRoutes.mockResolvedValue(undefined)
    mockAuthStore.landingRouteName = 'dyn:dashboard'

    router = {
      beforeEach: vi.fn((guard: NavigationGuard) => {
        beforeEachGuard = guard
      }),
      afterEach: vi.fn(),
      addRoute: vi.fn(() => vi.fn()),
      removeRoute: vi.fn(),
      hasRoute: vi.fn().mockReturnValue(true),
      resolve: vi.fn().mockReturnValue({ name: 'dyn:dashboard' })
    } as unknown as Router
    registerRouterGuards(router)
  })

  it('redirects to login when unauthenticated and route requires auth', async () => {
    const to = {
      meta: {},
      fullPath: '/dashboard',
      name: 'dashboard'
    } as unknown as RouteLocationNormalized

    const result = await beforeEachGuard(to, from, vi.fn())

    expect(result).toEqual({
      name: 'login',
      query: { redirect: '/dashboard' }
    })
  })

  it('allows access when authenticated', async () => {
    mockAuthStore.isAuthenticated = true
    const to = {
      meta: {},
      fullPath: '/dashboard',
      name: 'dashboard'
    } as unknown as RouteLocationNormalized

    const result = await beforeEachGuard(to, from, vi.fn())

    expect(result).toBe(true)
  })

  it('redirects to 403 if roles are missing', async () => {
    mockAuthStore.isAuthenticated = true
    mockAuthStore.hasAnyRole.mockReturnValue(false)
    const to = {
      meta: { roles: ['ADMIN'] },
      fullPath: '/admin',
      name: 'admin'
    } as unknown as RouteLocationNormalized

    const result = await beforeEachGuard(to, from, vi.fn())

    expect(result).toEqual({ name: 'forbidden' })
  })

  it('redirects the authenticated root route after dynamic routes load', async () => {
    mockAuthStore.isAuthenticated = true
    const to = {
      meta: {},
      fullPath: '/',
      name: 'layout-root'
    } as unknown as RouteLocationNormalized

    const result = await beforeEachGuard(to, from, vi.fn())

    expect(result).toEqual({ name: 'dyn:dashboard', replace: true })
  })

  it('redirects an authenticated user away from login to the dashboard', async () => {
    mockAuthStore.isAuthenticated = true
    const to = {
      meta: { requiresAuth: false },
      fullPath: '/login',
      name: 'login'
    } as unknown as RouteLocationNormalized

    const result = await beforeEachGuard(to, from, vi.fn())

    expect(result).toEqual({ name: 'dyn:dashboard' })
  })

  it('falls back to the root path when the dashboard route is unavailable', async () => {
    mockAuthStore.isAuthenticated = true
    vi.mocked(router.hasRoute).mockReturnValue(false)
    const to = {
      meta: { requiresAuth: false },
      fullPath: '/login',
      name: 'login'
    } as unknown as RouteLocationNormalized

    const result = await beforeEachGuard(to, from, vi.fn())

    expect(result).toEqual({ path: '/' })
  })

  it('falls back to the root path from login when no landing route is resolved', async () => {
    mockAuthStore.isAuthenticated = true
    mockAuthStore.landingRouteName = null
    const to = {
      meta: { requiresAuth: false },
      fullPath: '/login',
      name: 'login'
    } as unknown as RouteLocationNormalized

    const result = await beforeEachGuard(to, from, vi.fn())

    expect(result).toEqual({ path: '/' })
  })

  it('rejects orphaned dynamic routes that are not in the current session registry', async () => {
    mockAuthStore.isAuthenticated = true
    const to = {
      meta: {},
      fullPath: '/system/legacy',
      name: 'dyn:system-legacy'
    } as unknown as RouteLocationNormalized

    const result = await beforeEachGuard(to, from, vi.fn())

    expect(result).toEqual({
      name: 'not-found',
      params: { pathMatch: ['system', 'legacy'] },
      replace: true
    })
  })

  it('forces a fresh authorization bootstrap after restoring a cold session', async () => {
    mockAuthStore.restoreSession.mockImplementationOnce(async () => {
      mockAuthStore.isAuthenticated = true
      return true
    })
    const to = {
      meta: {},
      fullPath: '/dashboard',
      name: 'dashboard'
    } as unknown as RouteLocationNormalized

    const result = await beforeEachGuard(to, from, vi.fn())

    expect(mockAuthStore.loadDynamicRoutes).toHaveBeenCalledWith(router, true)
    expect(result).toBe(true)
  })

  it('does not redirect either concurrent guard when they share a successful restore', async () => {
    let finishRestore: ((restored: boolean) => void) | undefined
    const sharedRestore = new Promise<boolean>((resolve) => (finishRestore = resolve))
    mockAuthStore.restoreSession.mockReturnValue(sharedRestore)
    const firstTarget = {
      meta: {},
      fullPath: '/dashboard',
      name: 'dashboard'
    } as unknown as RouteLocationNormalized
    const secondTarget = {
      meta: {},
      fullPath: '/system/user',
      name: 'system-user'
    } as unknown as RouteLocationNormalized

    const first = beforeEachGuard(firstTarget, from, vi.fn())
    const second = beforeEachGuard(secondTarget, from, vi.fn())
    mockAuthStore.isAuthenticated = true
    finishRestore?.(true)

    await expect(Promise.all([first, second])).resolves.toEqual([true, true])
    expect(mockAuthStore.restoreSession).toHaveBeenCalledTimes(2)
    expect(mockAuthStore.loadDynamicRoutes).toHaveBeenCalledTimes(2)
  })

  it('routes an authenticated user to a retryable error page when menus cannot load', async () => {
    mockAuthStore.isAuthenticated = true
    mockAuthStore.loadDynamicRoutes.mockRejectedValueOnce(new Error('menus unavailable'))
    const to = {
      meta: {},
      fullPath: '/dashboard',
      name: 'dashboard'
    } as unknown as RouteLocationNormalized

    const result = await beforeEachGuard(to, from, vi.fn())

    expect(result).toEqual({
      name: 'authorization-unavailable',
      query: { redirect: '/dashboard' }
    })
  })

  it('restores authentication but skips menu bootstrap on the authorization error page', async () => {
    mockAuthStore.restoreSession.mockImplementationOnce(async () => {
      mockAuthStore.isAuthenticated = true
      return true
    })
    const to = {
      meta: { requiresAuth: true, skipAuthorizationBootstrap: true },
      fullPath: '/503?redirect=/dashboard',
      name: 'authorization-unavailable'
    } as unknown as RouteLocationNormalized

    const result = await beforeEachGuard(to, from, vi.fn())

    expect(result).toBe(true)
    expect(mockAuthStore.loadDynamicRoutes).not.toHaveBeenCalled()
  })

  it('rematches a deep link after its dynamic route is registered', async () => {
    mockAuthStore.isAuthenticated = true
    addDynamicRoutes(router, [{ path: '/dashboard', name: 'dyn:dashboard' } as RouteRecordRaw])
    const to = {
      meta: { requiresAuth: true },
      fullPath: '/dashboard',
      name: 'not-found'
    } as unknown as RouteLocationNormalized

    const result = await beforeEachGuard(to, from, vi.fn())

    expect(result).toEqual({ path: '/dashboard', replace: true })
  })

  it('renders 404 instead of looping when the rematched route is quarantined', async () => {
    mockAuthStore.isAuthenticated = true
    // resolve 命中一个物理残留但不在当前注册表中的 dyn 路由名。
    const to = {
      meta: { requiresAuth: true },
      fullPath: '/system/legacy',
      name: 'not-found'
    } as unknown as RouteLocationNormalized

    const result = await beforeEachGuard(to, from, vi.fn())

    expect(result).toBe(true)
  })
})
