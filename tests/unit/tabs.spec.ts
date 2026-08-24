import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { useTabStore } from '@/core/store/tabs'

function routeStub(name: string, fullPath: string, title: string): RouteLocationNormalizedLoaded {
  return {
    name,
    fullPath,
    path: fullPath,
    meta: { title },
    query: {}
  } as unknown as RouteLocationNormalizedLoaded
}

describe('Tab Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('recomputes the closable flag of existing tabs when the home route changes', () => {
    const tabs = useTabStore()
    tabs.addTab(routeStub('dyn:dashboard', '/dashboard', 'Dashboard'))
    tabs.addTab(routeStub('dyn:system-user', '/system/user', 'Users'))
    // 未解析落地页前，全部标签可关闭。
    expect(tabs.tabs.every((tab) => tab.closable)).toBe(true)

    tabs.setHomeRouteName('dyn:system-user')
    expect(tabs.tabs.find((tab) => tab.name === 'dyn:system-user')?.closable).toBe(false)
    expect(tabs.tabs.find((tab) => tab.name === 'dyn:dashboard')?.closable).toBe(true)

    // 落地页不是 dashboard 时，原有首页标签必须恢复可关闭。
    tabs.setHomeRouteName('dyn:dashboard')
    expect(tabs.tabs.find((tab) => tab.name === 'dyn:dashboard')?.closable).toBe(false)
    expect(tabs.tabs.find((tab) => tab.name === 'dyn:system-user')?.closable).toBe(true)
  })

  it('clears tabs and the home route name on reset', () => {
    const tabs = useTabStore()
    tabs.addTab(routeStub('dyn:dashboard', '/dashboard', 'Dashboard'))
    tabs.setHomeRouteName('dyn:dashboard')

    tabs.reset()

    expect(tabs.tabs).toEqual([])
    expect(tabs.homeRouteName).toBeNull()
  })

  it('removes revoked dynamic tabs and KeepAlive names when authorization changes', () => {
    const tabs = useTabStore()
    tabs.addTab(routeStub('dyn:dashboard', '/dashboard', 'Dashboard'))
    tabs.addTab(routeStub('dyn:system-user', '/system/user', 'Users'))
    tabs.addTab(routeStub('static:help', '/help', 'Help'))

    expect(tabs.activeKey).toBe('/help')
    expect(tabs.cachedViews).toEqual(['dyn:dashboard', 'dyn:system-user', 'static:help'])

    tabs.reconcileDynamicRoutes([{ name: 'dyn:dashboard', path: '/dashboard' }], 'dyn:dashboard')

    expect(tabs.tabs.map((tab) => tab.name)).toEqual(['dyn:dashboard', 'static:help'])
    expect(tabs.cachedViews).toEqual(['dyn:dashboard', 'static:help'])
    expect(tabs.tabs.find((tab) => tab.name === 'dyn:dashboard')?.closable).toBe(false)
    expect(tabs.activeKey).toBe('/help')

    tabs.removeTab('/help')
    tabs.addTab(routeStub('dyn:system-user', '/system/user', 'Users'))
    expect(tabs.activeKey).toBe('/system/user')

    tabs.reconcileDynamicRoutes([{ name: 'dyn:dashboard', path: '/dashboard' }], 'dyn:dashboard')
    expect(tabs.activeKey).toBe('/dashboard')
  })

  it('removes an old tab when an authorized route keeps its name but changes path', () => {
    const tabs = useTabStore()
    tabs.addTab(routeStub('dyn:dashboard', '/old-dashboard', 'Dashboard'))

    tabs.reconcileDynamicRoutes(
      [{ name: 'dyn:dashboard', path: '/new-dashboard' }],
      'dyn:dashboard'
    )

    expect(tabs.tabs).toEqual([])
    expect(tabs.cachedViews).toEqual([])
    expect(tabs.activeKey).toBe('')
  })

  it('keeps an authorized tab across case and trailing-slash differences', () => {
    const tabs = useTabStore()
    tabs.addTab(routeStub('dyn:dashboard', '/dashboard/', 'Dashboard'))

    tabs.reconcileDynamicRoutes([{ name: 'dyn:dashboard', path: '/Dashboard' }], 'dyn:dashboard')

    expect(tabs.tabs).toHaveLength(1)
    expect(tabs.tabs[0]?.name).toBe('dyn:dashboard')
    expect(tabs.tabs[0]?.closable).toBe(false)
    expect(tabs.activeKey).toBe('/dashboard/')
  })
})
