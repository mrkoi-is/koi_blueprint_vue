import { beforeEach, describe, expect, it, vi } from 'vitest'
import { registerRouterGuards } from '@/core/router/guards'
import type { NavigationGuard, RouteLocationNormalized, Router } from 'vue-router'

const mockAuthStore = {
  isAuthenticated: false,
  hasAnyRole: vi.fn().mockReturnValue(true),
  restoreSession: vi.fn(),
  loadDynamicRoutes: vi.fn()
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

    router = {
      beforeEach: vi.fn((guard: NavigationGuard) => {
        beforeEachGuard = guard
      }),
      afterEach: vi.fn(),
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
    const to = {
      meta: { requiresAuth: true },
      fullPath: '/dashboard',
      name: 'not-found'
    } as unknown as RouteLocationNormalized

    const result = await beforeEachGuard(to, from, vi.fn())

    expect(result).toEqual({ path: '/dashboard', replace: true })
  })
})
