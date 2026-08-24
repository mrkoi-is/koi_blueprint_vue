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
})
