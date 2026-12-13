import { observations } from '@/core/observations'
import {
  getCurrentScope,
  onScopeDispose,
  nextTick,
  ref,
  shallowRef,
  type Ref,
  type ShallowRef
} from 'vue'
import type { ApiError } from '@/core/api'

interface UseApiState<T> {
  data: ShallowRef<T | null>
  loading: Ref<boolean>
  error: ShallowRef<ApiError | Error | null>
  execute: (...args: unknown[]) => Promise<T | null>
  reset: () => void
}

/** useApi 请求 Hook 的可选配置项。 */
export interface UseApiOptions<A extends unknown[]> {
  /** 是否在组件挂载/初始化时立即触发请求。 */
  immediate?: boolean
  /** 立即触发时的初始调用入参。 */
  initialArgs?: A
}

/**
 * 轻量级异步请求响应式包装 Hook。
 * 为任意异步函数（通常是业务模块的 `api.ts` 调用）提供 Vue 友好的响应式状态
 * （`data`、`loading`、`error`），在 `<script setup>` 中轻松处理按钮点击或组件挂载加载。
 *
 * @param fn 异步请求函数
 * @param options 可选配置项
 *
 * @example
 * ```ts
 * const { data, loading, execute } = useApi(authApi.me)
 * onMounted(() => execute())
 * ```
 */
export function useApi<T, A extends unknown[]>(
  fn: (...args: A) => Promise<T>,
  options: UseApiOptions<A> = {}
): UseApiState<T> {
  return useTracedApi<T, A>((_trace, ...args) => fn(...args), options)
}

export interface ApiTrace {
  readonly headers: { readonly 'X-Koi-Trace': string; readonly 'X-Koi-Parent': string }
}

/** 需要跨异步边界时显式将 trace.headers 交给当前请求。 */
export function useTracedApi<T, A extends unknown[]>(
  fn: (trace: ApiTrace, ...args: A) => Promise<T>,
  options: UseApiOptions<A> = {}
): UseApiState<T> {
  const data = shallowRef<T | null>(null)
  const loading = ref(false)
  const error = shallowRef<ApiError | Error | null>(null)
  let latestRequest = 0
  if (getCurrentScope())
    onScopeDispose(() => {
      latestRequest++
    })

  async function execute(...args: unknown[]): Promise<T | null> {
    const request = ++latestRequest
    const task = observations.begin('api.operation')
    loading.value = true
    error.value = null
    try {
      const result = await fn(
        { headers: { 'X-Koi-Trace': task.id, 'X-Koi-Parent': task.span } },
        ...(args as A)
      )
      task.finish(request === latestRequest ? 'ok' : 'cancelled')
      if (request === latestRequest) {
        const apply = observations.begin('api.apply', task.id, task.span)
        data.value = result
        void nextTick().then(() => apply.finish(request === latestRequest ? 'ok' : 'cancelled'))
      }
      return result
    } catch (err) {
      task.finish(request === latestRequest ? 'failed' : 'cancelled')
      if (request === latestRequest) {
        error.value = err instanceof Error ? err : new Error(String(err))
      }
      return null
    } finally {
      if (request === latestRequest) loading.value = false
    }
  }

  function reset(): void {
    latestRequest++
    data.value = null
    error.value = null
    loading.value = false
  }

  if (options.immediate) {
    void execute(...(options.initialArgs ?? ([] as unknown as A)))
  }

  return { data, loading, error, execute, reset }
}
