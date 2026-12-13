import { expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import PageContainer from '@/shared/components/PageContainer.vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { observations, observeRoutes } from '@/core/observations'

function mountPage() {
  const app = createApp(PageContainer)
  app.mount(document.createElement('div'))
  return app
}

it('separates first route from warm navigation and disposes observers', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ['/a', '/b'].map((path) => ({ path, component: {} }))
  })
  const callback = vi.spyOn(observations, 'begin')
  const frames: Array<FrameRequestCallback> = []
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => frames.push(fn))
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.stubGlobal('PerformanceObserver', undefined)
  const stop = observeRoutes(router)
  try {
    for (const path of ['/a', '/b', '/a']) {
      await router.push(path)
      while (frames.length) frames.shift()?.(0)
    }
    expect(
      callback.mock.calls.filter(([key]) => key === 'route.initialPaintOpportunity')
    ).toHaveLength(1)
    expect(callback.mock.calls.filter(([key]) => key === 'route.paintOpportunity')).toHaveLength(2)
    expect(observations.snapshot().counters['observer.unavailable']?.total).toBeGreaterThan(0)
    stop()
    const n = callback.mock.calls.length
    await router.push('/b')
    expect(callback.mock.calls).toHaveLength(n)
  } finally {
    stop()
    callback.mockRestore()
    vi.unstubAllGlobals()
  }
})

it('进入视口与取消分别收尾，卸载释放监听', () => {
  const release = vi.fn()
  let send: ((visible: boolean) => void) | undefined
  class Observer {
    constructor(report: (entries: Array<{ isIntersecting: boolean }>) => void) {
      send = (visible) => report([{ isIntersecting: visible }])
    }
    observe() {}
    disconnect() {
      release()
    }
  }
  vi.stubGlobal('IntersectionObserver', Observer)
  const count = () => observations.snapshot().counters['page.inViewport']?.total ?? 0
  const before = count()
  try {
    const first = mountPage()
    send?.(false)
    expect(count()).toBe(before)
    send?.(true)
    first.unmount()
    mountPage().unmount()
    expect(count()).toBe(before + 2)
    expect(release).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
  }
})
