import { ref, shallowRef, type Ref, type ShallowRef } from 'vue'
import type { ApiError } from '@/core/api'

interface UseApiState<T> {
  data: ShallowRef<T | null>
  loading: Ref<boolean>
  error: ShallowRef<ApiError | Error | null>
  execute: (...args: unknown[]) => Promise<T | null>
  reset: () => void
}

/**
 * Tiny request wrapper that gives a Vue-friendly reactive surface
 * (`data`, `loading`, `error`) around any async function — typically a domain
 * `api.ts` call. Use it inside `<script setup>` to wire a button click or an
 * `onMounted` fetch without juggling try/catch and refs manually.
 *
 * @example
 * const { data, loading, execute } = useApi(authApi.fetchProfile)
 * onMounted(() => execute())
 */
export function useApi<T, A extends unknown[]>(
  fn: (...args: A) => Promise<T>,
  options: { immediate?: boolean; initialArgs?: A } = {}
): UseApiState<T> {
  const data = shallowRef<T | null>(null)
  const loading = ref(false)
  const error = shallowRef<ApiError | Error | null>(null)

  async function execute(...args: unknown[]): Promise<T | null> {
    loading.value = true
    error.value = null
    try {
      const result = await fn(...(args as A))
      data.value = result
      return result
    } catch (err) {
      error.value = err instanceof Error ? err : new Error(String(err))
      return null
    } finally {
      loading.value = false
    }
  }

  function reset(): void {
    data.value = null
    error.value = null
    loading.value = false
  }

  if (options.immediate) {
    void execute(...(options.initialArgs ?? ([] as unknown as A)))
  }

  return { data, loading, error, execute, reset }
}
