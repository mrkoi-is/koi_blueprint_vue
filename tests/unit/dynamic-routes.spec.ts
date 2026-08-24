import { describe, expect, it, vi } from 'vitest'
import type { RouteRecordRaw, Router } from 'vue-router'
import {
  addDynamicRoutes,
  generateDynamicRoutes,
  hasDynamicRoutes,
  hasPendingRouteRemovals,
  isDynamicRouteRegistered,
  resetDynamicRoutes,
  resolveLandingRouteName
} from '@/core/router/dynamic'
import type { MenuItemRaw } from '@/core/router/types'

function createRouterStub(): Router {
  const routes = new Set<string>()
  return {
    addRoute: vi.fn((_parentName: string, route: RouteRecordRaw) => {
      routes.add(String(route.name))
      return () => routes.delete(String(route.name))
    }),
    hasRoute: vi.fn((name: string | symbol) => routes.has(String(name))),
    removeRoute: vi.fn((name: string | symbol) => routes.delete(String(name)))
  } as unknown as Router
}

describe('dynamic route registry', () => {
  it('isolates registrations and resets by Router instance', () => {
    const firstRouter = createRouterStub()
    const secondRouter = createRouterStub()
    const routes = [{ path: '/dashboard', name: 'dyn:dashboard' }] as RouteRecordRaw[]

    addDynamicRoutes(firstRouter, routes)
    addDynamicRoutes(secondRouter, routes)

    expect(firstRouter.addRoute).toHaveBeenCalledOnce()
    expect(secondRouter.addRoute).toHaveBeenCalledOnce()
    expect(hasDynamicRoutes(firstRouter)).toBe(true)
    expect(hasDynamicRoutes(secondRouter)).toBe(true)

    resetDynamicRoutes(firstRouter)

    expect(hasDynamicRoutes(firstRouter)).toBe(false)
    expect(hasDynamicRoutes(secondRouter)).toBe(true)
    expect(secondRouter.removeRoute).not.toHaveBeenCalled()
  })

  it('quarantines failed removals from the active registry and keeps them tracked for retry', () => {
    const router = createRouterStub()
    const routes = [
      { path: '/dashboard', name: 'dyn:dashboard' },
      { path: '/system', name: 'dyn:system' }
    ] as RouteRecordRaw[]

    addDynamicRoutes(router, routes)
    vi.mocked(router.removeRoute).mockImplementation((name) => {
      if (name === 'dyn:dashboard') throw new Error('router removal failed')
      return undefined
    })

    expect(() => resetDynamicRoutes(router)).toThrowError(
      expect.objectContaining({
        name: 'AggregateError',
        message:
          'Failed to remove 1 dynamic route(s); they are quarantined from the active registry and tracked for retry'
      })
    )
    expect(router.removeRoute).toHaveBeenCalledTimes(2)
    expect(router.removeRoute).toHaveBeenNthCalledWith(2, 'dyn:system')
    // 当前授权立即失效：残留路由不再被守卫或加载短路视为有效。
    expect(isDynamicRouteRegistered(router, 'dyn:system')).toBe(false)
    expect(isDynamicRouteRegistered(router, 'dyn:dashboard')).toBe(false)
    expect(hasDynamicRoutes(router)).toBe(false)
    // 但移除失败的记录保留在隔离集合中，可追踪、可重试。
    expect(hasPendingRouteRemovals(router)).toBe(true)

    // Router 恢复后重试清理，隔离集合随之彻底清空。
    vi.mocked(router.removeRoute).mockImplementation(() => undefined)
    resetDynamicRoutes(router)
    expect(hasPendingRouteRemovals(router)).toBe(false)

    addDynamicRoutes(router, routes)
    expect(router.addRoute).toHaveBeenCalledTimes(4)
  })

  it('retries stale route removal before adding a new authorization tree', () => {
    const router = createRouterStub()
    const oldRoutes = [{ path: '/admin', name: 'dyn:admin' }] as RouteRecordRaw[]
    const newRoutes = [{ path: '/dashboard', name: 'dyn:dashboard' }] as RouteRecordRaw[]

    addDynamicRoutes(router, oldRoutes)
    vi.mocked(router.removeRoute).mockImplementationOnce(() => {
      throw new Error('router removal failed')
    })
    expect(() => resetDynamicRoutes(router)).toThrow()
    expect(hasPendingRouteRemovals(router)).toBe(true)

    // 新会话加载新树时必须先清理隔离的残留路由。
    addDynamicRoutes(router, newRoutes)

    expect(router.removeRoute).toHaveBeenCalledTimes(2)
    expect(router.removeRoute).toHaveBeenLastCalledWith('dyn:admin')
    expect(hasPendingRouteRemovals(router)).toBe(false)
    expect(isDynamicRouteRegistered(router, 'dyn:dashboard')).toBe(true)
    expect(isDynamicRouteRegistered(router, 'dyn:admin')).toBe(false)
  })

  it('registers nested child route names as active authorization', () => {
    const router = createRouterStub()
    const routes = [
      {
        path: 'system',
        name: 'dyn:system',
        children: [
          { path: 'user', name: 'dyn:system-user', component: vi.fn() },
          { path: 'role', name: 'dyn:system-role', component: vi.fn() }
        ]
      }
    ] as unknown as RouteRecordRaw[]

    addDynamicRoutes(router, routes)

    expect(isDynamicRouteRegistered(router, 'dyn:system')).toBe(true)
    expect(isDynamicRouteRegistered(router, 'dyn:system-user')).toBe(true)
    expect(isDynamicRouteRegistered(router, 'dyn:system-role')).toBe(true)
    expect(isDynamicRouteRegistered(router, 'dyn:other')).toBe(false)
  })

  it('rolls back a partial batch when adding a later route fails and allows a clean retry', () => {
    const router = createRouterStub()
    const routes = [
      { path: '/dashboard', name: 'dyn:dashboard' },
      { path: '/system', name: 'dyn:system' }
    ] as RouteRecordRaw[]
    const addRoute = vi.mocked(router.addRoute)
    const originalImplementation = addRoute.getMockImplementation()
    if (!originalImplementation) throw new Error('Router stub is missing addRoute implementation')
    addRoute
      .mockImplementationOnce(originalImplementation)
      .mockImplementationOnce(() => {
        throw new Error('router add failed')
      })
      .mockImplementation(originalImplementation)

    expect(() => addDynamicRoutes(router, routes)).toThrow('router add failed')
    expect(router.hasRoute('dyn:dashboard')).toBe(false)
    expect(hasDynamicRoutes(router)).toBe(false)

    addDynamicRoutes(router, routes)

    expect(router.hasRoute('dyn:dashboard')).toBe(true)
    expect(router.hasRoute('dyn:system')).toBe(true)
    expect(hasDynamicRoutes(router)).toBe(true)
  })

  it('quarantines an earlier route when partial-batch rollback also fails', () => {
    const router = createRouterStub()
    const routes = [
      { path: '/dashboard', name: 'dyn:dashboard' },
      { path: '/system', name: 'dyn:system' }
    ] as RouteRecordRaw[]
    const addRoute = vi.mocked(router.addRoute)
    const originalImplementation = addRoute.getMockImplementation()
    if (!originalImplementation) throw new Error('Router stub is missing addRoute implementation')

    addRoute
      .mockImplementationOnce(() => () => {
        throw new Error('router rollback failed')
      })
      .mockImplementationOnce(() => {
        throw new Error('router add failed')
      })
      .mockImplementation(originalImplementation)

    expect(() => addDynamicRoutes(router, routes)).toThrowError(
      expect.objectContaining({
        name: 'AggregateError',
        message: 'Failed to add dynamic routes and roll back 1 route(s)'
      })
    )
    expect(isDynamicRouteRegistered(router, 'dyn:dashboard')).toBe(false)
    expect(hasDynamicRoutes(router)).toBe(false)
    expect(hasPendingRouteRemovals(router)).toBe(true)

    vi.mocked(router.hasRoute).mockReturnValueOnce(true)
    resetDynamicRoutes(router)

    expect(router.removeRoute).toHaveBeenCalledWith('dyn:dashboard')
    expect(hasPendingRouteRemovals(router)).toBe(false)

    addDynamicRoutes(router, routes)
    expect(isDynamicRouteRegistered(router, 'dyn:dashboard')).toBe(true)
    expect(isDynamicRouteRegistered(router, 'dyn:system')).toBe(true)
  })
})

describe('dynamic route generation', () => {
  it('drops containers left empty by role filtering and leaves without components', () => {
    const menus: MenuItemRaw[] = [
      {
        path: 'admin',
        name: 'admin',
        title: 'Admin',
        children: [
          {
            path: 'users',
            name: 'admin-users',
            title: 'Users',
            component: 'system/views/UserListView',
            roles: ['ADMIN']
          }
        ]
      },
      { path: 'broken', name: 'broken', title: 'Broken' } as unknown as MenuItemRaw,
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      }
    ]

    const routes = generateDynamicRoutes(menus, ['USER'])

    expect(routes.map((route) => route.name)).toEqual(['dyn:dashboard'])
  })

  it('rejects a declared component path that does not exist in the application bundle', () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    const routes = generateDynamicRoutes(
      [
        {
          path: 'missing',
          name: 'missing',
          title: 'Missing',
          component: 'missing/views/NoSuchView'
        }
      ],
      []
    )

    expect(routes).toEqual([])
    expect(warning).toHaveBeenCalledWith(
      '[dynamic-routes] Component not found: missing/views/NoSuchView; route ignored'
    )
    warning.mockRestore()
  })

  it('rejects an explicitly empty children collection instead of treating it as a leaf', () => {
    const routes = generateDynamicRoutes(
      [
        {
          path: 'malformed',
          name: 'malformed',
          title: 'Malformed',
          component: 'dashboard/views/DashboardView',
          children: []
        } as unknown as MenuItemRaw
      ],
      []
    )

    expect(routes).toEqual([])
  })

  it('replaces a redirect to a filtered child with the first retained child', () => {
    const menus: MenuItemRaw[] = [
      {
        path: 'system',
        name: 'system',
        title: 'System',
        redirect: '/system/admin',
        children: [
          {
            path: 'user',
            name: 'system-user',
            title: 'Users',
            component: 'system/views/UserListView',
            order: 1
          },
          {
            path: 'admin',
            name: 'system-admin',
            title: 'Admin',
            component: 'system/views/RoleListView',
            roles: ['ADMIN'],
            order: 2
          }
        ]
      }
    ]

    const [systemRoute] = generateDynamicRoutes(menus, ['USER'])

    expect(systemRoute?.redirect).toBe('/system/user')
    expect(systemRoute?.children?.map((route) => route.name)).toEqual(['dyn:system-user'])
  })

  it('keeps a valid redirect to an authorised child', () => {
    const menus: MenuItemRaw[] = [
      {
        path: 'system',
        name: 'system',
        title: 'System',
        redirect: '/system/role',
        children: [
          {
            path: 'user',
            name: 'system-user',
            title: 'Users',
            component: 'system/views/UserListView'
          },
          {
            path: 'role',
            name: 'system-role',
            title: 'Roles',
            component: 'system/views/RoleListView'
          }
        ]
      }
    ]

    expect(generateDynamicRoutes(menus, [])[0]?.redirect).toBe('/system/role')
  })

  it('rejects duplicate route names across the whole tree', () => {
    const menus: MenuItemRaw[] = [
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      },
      {
        path: 'system',
        name: 'system',
        title: 'System',
        children: [
          {
            path: 'dashboard',
            name: 'dashboard',
            title: 'Dashboard copy',
            component: 'dashboard/views/DashboardView'
          }
        ]
      }
    ]

    expect(() => generateDynamicRoutes(menus, [])).toThrow(
      'Duplicate dynamic route name "dyn:dashboard"'
    )
  })

  it('rejects duplicate resolved route paths across the whole tree', () => {
    const menus: MenuItemRaw[] = [
      {
        path: '/system/user',
        name: 'system-user-alias',
        title: 'Users alias',
        component: 'system/views/UserListView'
      },
      {
        path: 'system',
        name: 'system',
        title: 'System',
        children: [
          {
            path: 'user',
            name: 'system-user',
            title: 'Users',
            component: 'system/views/UserListView'
          }
        ]
      }
    ]

    expect(() => generateDynamicRoutes(menus, [])).toThrow(
      'Duplicate dynamic route path "/system/user"'
    )
  })

  it('resolves the landing route as the first visible executable leaf without assuming dashboard', () => {
    const menus: MenuItemRaw[] = [
      {
        path: 'system',
        name: 'system',
        title: 'System',
        order: 1,
        children: [
          {
            path: 'role',
            name: 'system-role',
            title: 'Roles',
            component: 'system/views/RoleListView',
            order: 2
          },
          {
            path: 'user',
            name: 'system-user',
            title: 'Users',
            component: 'system/views/UserListView',
            order: 1
          }
        ]
      },
      {
        path: 'audit',
        name: 'audit',
        title: 'Audit',
        component: 'dashboard/views/DashboardView',
        hidden: true,
        order: 0
      }
    ]

    const routes = generateDynamicRoutes(menus, [])

    expect(resolveLandingRouteName(routes)).toBe('dyn:system-user')
  })

  it('returns no landing route when the tree has no visible executable leaf', () => {
    expect(resolveLandingRouteName([])).toBeUndefined()
  })

  it('skips hidden containers together with their whole subtree when resolving landing', () => {
    const menus: MenuItemRaw[] = [
      {
        path: 'internal',
        name: 'internal',
        title: 'Internal',
        hidden: true,
        order: 0,
        children: [
          {
            path: 'audit',
            name: 'internal-audit',
            title: 'Audit',
            component: 'dashboard/views/DashboardView'
          }
        ]
      },
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView',
        order: 1
      }
    ]

    expect(resolveLandingRouteName(generateDynamicRoutes(menus, []))).toBe('dyn:dashboard')
  })

  it('rejects dynamic paths colliding with reserved static routes case-insensitively', () => {
    const menus: MenuItemRaw[] = [
      {
        path: 'Login',
        name: 'login-copy',
        title: 'Login copy',
        component: 'dashboard/views/DashboardView'
      }
    ]

    expect(() => generateDynamicRoutes(menus, [], ['/login', '/403'])).toThrow(
      'Dynamic route path "/Login" ("dyn:login-copy") conflicts with a static route'
    )
  })

  it('rejects duplicate paths that only differ by case', () => {
    const menus: MenuItemRaw[] = [
      {
        path: 'dashboard',
        name: 'dashboard',
        title: 'Dashboard',
        component: 'dashboard/views/DashboardView'
      },
      {
        path: 'Dashboard',
        name: 'dashboard-copy',
        title: 'Dashboard copy',
        component: 'dashboard/views/DashboardView'
      }
    ]

    expect(() => generateDynamicRoutes(menus, [])).toThrow(
      'Duplicate dynamic route path "/Dashboard"'
    )
  })

  it('rejects parameterized menu paths before they can become an unusable landing route', () => {
    const menus: MenuItemRaw[] = [
      {
        path: 'users/:id',
        name: 'user-by-id',
        title: 'User by id',
        component: 'system/views/UserListView'
      }
    ]

    expect(() => generateDynamicRoutes(menus, [])).toThrow('not a supported concrete menu path')
  })

  it('rejects wildcard menu paths before they can conflict with the static catch-all', () => {
    const menus: MenuItemRaw[] = [
      {
        path: ':anything(.*)*',
        name: 'dynamic-catch-all',
        title: 'Dynamic catch all',
        component: 'dashboard/views/DashboardView'
      }
    ]

    expect(() => generateDynamicRoutes(menus, [], ['/:pathMatch(.*)*'])).toThrow(
      'not a supported concrete menu path'
    )
  })

  it.each([
    'reports?scope=all',
    'reports#latest',
    'reports//daily',
    '../admin',
    'reports/../admin',
    'reports/%2e/admin',
    'reports/%2E%2E/login'
  ])('rejects non-concrete menu path %s', (path) => {
    expect(() =>
      generateDynamicRoutes(
        [
          {
            path,
            name: 'invalid-path',
            title: 'Invalid path',
            component: 'dashboard/views/DashboardView'
          }
        ],
        []
      )
    ).toThrow('not a supported concrete menu path')
  })
})
