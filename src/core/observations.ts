import { LocalHistory } from './local-history'
import { browserHistory } from './browser-history'
import { PerformanceRecorder } from './performance'
import type { Router } from 'vue-router'

export const observations = new PerformanceRecorder(() => performance.now())
export function observeRoutes(router: Router) {
  const local = new LocalHistory(observations, browserHistory)
  const spans = new WeakMap<object, ReturnType<typeof observations.begin>>()
  let paint = 0
  let first = true
  let visible: ReturnType<typeof observations.begin> | undefined
  function cancelPending() {
    if (paint) cancelAnimationFrame(paint)
    visible?.finish('cancelled')
    paint = 0
    visible = undefined
  }
  const removeError = router.onError((_error, to) => {
    spans.get(to)?.finish('failed')
    spans.delete(to)
    cancelPending()
  })
  const before = router.beforeEach((to) => {
    cancelPending()
    spans.set(to, observations.begin('route.resolve'))
  })
  const after = router.afterEach((to, _from, failure) => {
    const attempt = spans.get(to)
    attempt?.finish(failure ? 'cancelled' : 'ok')
    if (attempt && !failure && typeof requestAnimationFrame !== 'undefined') {
      cancelPending()
      visible = observations.begin(
        first ? 'route.initialPaintOpportunity' : 'route.paintOpportunity',
        attempt.id,
        attempt.span
      )
      first = false
      paint = requestAnimationFrame(() => {
        paint = requestAnimationFrame(() => {
          visible?.finish(document.visibilityState === 'hidden' ? 'cancelled' : 'ok')
          visible = undefined
          paint = 0
        })
      })
    }
    if (attempt && !failure && typeof requestAnimationFrame === 'undefined') {
      observations.observe('unsupported.animationFrame', 0)
      first = false
    }
    spans.delete(to)
  })
  const observer = observeBrowserEntries()
  const pause = () => {
    cancelPending()
    void observations.flush()
    void local.flush()
  }
  if (typeof window !== 'undefined') window.addEventListener('pagehide', pause)
  return () => {
    if (typeof window !== 'undefined') window.removeEventListener('pagehide', pause)
    cancelPending()
    local.stop()
    before()
    removeError()
    after()
    observer?.disconnect()
  }
}

function observeBrowserEntries() {
  let observer: PerformanceObserver | undefined
  if (typeof PerformanceObserver === 'undefined') {
    observations.observe('observer.unavailable', 0)
  } else {
    try {
      observer = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          observations.observe(
            'web.' + e.entryType,
            e.entryType === 'paint' ? e.startTime : e.duration
          )
        }
      })
      const kinds = PerformanceObserver.supportedEntryTypes.filter((k) =>
        ['longtask', 'event', 'resource', 'paint'].includes(k)
      )
      if (kinds.length) observer.observe({ entryTypes: kinds })
      for (const kind of ['longtask', 'event', 'resource', 'paint']) {
        if (!kinds.includes(kind)) observations.observe('unsupported.' + kind, 0)
      }
    } catch {
      observer?.disconnect()
      observations.observe('observer.unavailable', 0, 'failed')
    }
  }
  return observer
}
