import { onUnmounted } from 'vue'

/**
 * 在组件卸载时自动取消进行中的请求。
 *
 * 用法：
 * ```ts
 * const { signal, abort, reset } = useAbortController()
 * // 传递给 HTTP 请求
 * http.get('/api/data', { signal: signal.value })
 * // 手动取消
 * abort()
 * // 重置以复用（生成新的 AbortController）
 * reset()
 * ```
 */
export function useAbortController() {
  let controller = new AbortController()

  /** 当前 AbortSignal — 传递给请求配置。 */
  function getSignal(): AbortSignal {
    return controller.signal
  }

  /** 取消当前进行中的请求。 */
  function abort(): void {
    controller.abort()
  }

  /**
   * 重置控制器，生成新的 AbortController。
   * 调用此方法后，旧的 signal 已取消，后续请求应使用新的 signal。
   */
  function reset(): void {
    controller = new AbortController()
  }

  // 组件卸载时自动取消所有挂起的请求
  onUnmounted(() => {
    controller.abort()
  })

  return {
    /** 获取当前的 AbortSignal。 */
    get signal() {
      return getSignal()
    },
    abort,
    reset
  }
}
