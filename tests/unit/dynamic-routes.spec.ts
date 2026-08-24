import { describe, expect, it, vi } from 'vitest'
import type { RouteRecordRaw, Router } from 'vue-router'
import {
  addDynamicRoutes,
  generateDynamicRoutes,
  hasDynamicRoutes,
  resetDynamicRoutes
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

  it('attempts every removal, clears the registry, and reports all failures', () => {
    const router = createRouterStub()
    const routes = [
      { path: '/dashboard', name: 'dyn:dashboard' },
      { path: '/system', name: 'dyn:system' }
    ] as RouteRecordRaw[]

    addDynamicRoutes(router, routes)
    vi.mocked(router.removeRoute).mockImplementation((name) => {
      if (name === 'dyn:dashboard') throw new Error('router removal failed')
    })

    expect(() => resetDynamicRoutes(router)).toThrowError(
      expect.objectContaining({
        name: 'AggregateError',
        message: 'Failed to remove 1 dynamic route(s); the registry was cleared'
      })
    )
    expect(router.removeRoute).toHaveBeenCalledTimes(2)
    expect(router.removeRoute).toHaveBeenNthCalledWith(2, 'dyn:system')
    expect(hasDynamicRoutes(router)).toBe(false)

    addDynamicRoutes(router, routes)
    expect(router.addRoute).toHaveBeenCalledTimes(4)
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
})
