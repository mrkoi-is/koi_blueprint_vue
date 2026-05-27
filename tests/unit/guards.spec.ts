import { describe, it, expect, vi, beforeEach } from 'vitest'
import { registerRouterGuards } from '@/core/router/guards'
import type { Router, RouteLocationNormalized } from 'vue-router'

const mockAuthStore = {
  isAuthenticated: false,
  hasAnyRole: vi.fn().mockReturnValue(true)
}

vi.mock('@/modules/auth/store', () => ({
  useAuthStore: () => mockAuthStore
}))

describe('Router Guards', () => {
  let router: any

  beforeEach(() => {
    vi.clearAllMocks()
    mockAuthStore.isAuthenticated = false
    mockAuthStore.hasAnyRole.mockReturnValue(true)

    // Minimal router mock
    router = {
      beforeEach: vi.fn(),
      afterEach: vi.fn(),
      hasRoute: vi.fn().mockReturnValue(true)
    }
    registerRouterGuards(router as unknown as Router)
  })

  it('redirects to login when unauthenticated and route requires auth', async () => {
    const beforeEachGuard = router.beforeEach.mock.calls[0][0]
    
    const to = { meta: {}, fullPath: '/dashboard', name: 'dashboard' } as unknown as RouteLocationNormalized
    
    const result = await beforeEachGuard(to)
    
    expect(result).toEqual({
      name: 'login',
      query: { redirect: '/dashboard' }
    })
  })

  it('allows access when authenticated', async () => {
    mockAuthStore.isAuthenticated = true
    const beforeEachGuard = router.beforeEach.mock.calls[0][0]
    
    const to = { meta: {}, fullPath: '/dashboard', name: 'dashboard' } as unknown as RouteLocationNormalized
    
    const result = await beforeEachGuard(to)
    
    expect(result).toBe(true) // Proceed normally
  })

  it('redirects to 403 if roles are missing', async () => {
    mockAuthStore.isAuthenticated = true
    mockAuthStore.hasAnyRole.mockReturnValue(false)
    const beforeEachGuard = router.beforeEach.mock.calls[0][0]
    
    const to = { meta: { roles: ['ADMIN'] }, fullPath: '/admin', name: 'admin' } as unknown as RouteLocationNormalized
    
    const result = await beforeEachGuard(to)
    
    expect(result).toEqual({ name: 'forbidden' })
  })
})
