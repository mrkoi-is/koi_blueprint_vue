import axios, {
  type AxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig
} from 'axios'
import { apiNotifier } from './notifier'
import { ApiError, type ApiResponse } from './types'
import { storage } from '@/shared/utils'

/**
 * Per-request behavioural toggles. Extend `AxiosRequestConfig` so any call site
 * may pass them through `request({ skipAuth: true, ... })`.
 */
export interface RequestExtras {
  /** Skip attaching the Authorization header (e.g. for login). */
  skipAuth?: boolean
  /** Skip the default toast-on-error behaviour. Callers may surface their own UI. */
  silent?: boolean
  /** Return the raw envelope instead of unwrapping `.data`. */
  rawResponse?: boolean
}

type AppRequestConfig<D = unknown> = AxiosRequestConfig<D> & RequestExtras

const TOKEN_KEY = 'auth:token'
const REFRESH_TOKEN_KEY = 'auth:refresh_token'

function readToken(): string | null {
  return storage.getRaw(TOKEN_KEY)
}

export function setAuthToken(token: string | null): void {
  if (token) {
    storage.setRaw(TOKEN_KEY, token)
  } else {
    storage.remove(TOKEN_KEY)
  }
}

function readRefreshToken(): string | null {
  return storage.getRaw(REFRESH_TOKEN_KEY)
}

export function setRefreshToken(token: string | null): void {
  if (token) {
    storage.setRaw(REFRESH_TOKEN_KEY, token)
  } else {
    storage.remove(REFRESH_TOKEN_KEY)
  }
}

/** 清除所有认证令牌。 */
function clearAllTokens(): void {
  setAuthToken(null)
  setRefreshToken(null)
}

/** 刷新令牌请求去重用的 Promise 缓存。 */
let refreshPromise: Promise<boolean> | null = null

/**
 * Build a configured Axios instance. Exported as a factory so test suites can
 * stand up an isolated client with their own base URL / interceptors.
 */
export function createApiClient(baseURL: string): AxiosInstance {
  const instance = axios.create({
    baseURL,
    timeout: 20_000,
    withCredentials: false,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    }
  })

  instance.interceptors.request.use((config: InternalAxiosRequestConfig) => {
    const extras = config as InternalAxiosRequestConfig & RequestExtras
    if (!extras.skipAuth) {
      const token = readToken()
      if (token && config.headers) {
        config.headers.set?.('Authorization', `Bearer ${token}`)
      }
    }
    return config
  })

  instance.interceptors.response.use(
    (response: AxiosResponse<ApiResponse<unknown>>) => {
      const cfg = response.config as InternalAxiosRequestConfig & RequestExtras
      const envelope = response.data

      if (cfg.rawResponse) return response

      if (!envelope || envelope.code !== 'OK') {
        throw new ApiError({
          code: envelope?.code ?? 'UNKNOWN',
          message: envelope?.message ?? 'Unexpected response shape',
          status: response.status,
          requestId: envelope?.requestId
        })
      }

      // Replace `response.data` with the unwrapped payload so callers may type
      // `request<User>(...)` and consume `result` directly.
      response.data = envelope.data as never
      return response
    },
    async (error: AxiosError<ApiResponse<unknown>>) => {
      const cfg = (error.config ?? {}) as AppRequestConfig
      const status = error.response?.status ?? 0
      const envelope = error.response?.data
      const apiError = new ApiError({
        code: envelope?.code ?? error.code ?? 'NETWORK_ERROR',
        message: envelope?.message ?? error.message ?? 'Network error',
        status,
        requestId: envelope?.requestId
      })

      if (status === 401) {
        // 尝试无感刷新令牌
        const refreshToken = readRefreshToken()
        if (refreshToken && !cfg.skipAuth) {
          try {
            const success = await tryRefreshToken(instance, refreshToken)
            if (success && error.config) {
              // 刷新成功，使用新令牌重试原请求
              return instance.request(error.config)
            }
          } catch {
            // 刷新失败，继续走清除逻辑
          }
        }

        clearAllTokens()
        if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
          window.location.assign('/login')
        }
      }

      if (!cfg.silent) {
        apiNotifier.error(apiError.message)
      }

      return Promise.reject(apiError)
    }
  )

  return instance
}

/**
 * 尝试刷新令牌（带并发控制）。
 */
async function tryRefreshToken(instance: AxiosInstance, refreshToken: string): Promise<boolean> {
  if (refreshPromise) {
    return refreshPromise
  }

  refreshPromise = new Promise((resolve, reject) => {
    // 使用单独的 request 以避免死循环，并携带刷新令牌
    instance
      .post<ApiResponse<{ token: string; refreshToken: string }>>(
        '/v1/auth/refresh',
        { refreshToken },
        { skipAuth: true } as AppRequestConfig
      )
      .then((response) => {
        const data = response.data.data
        setAuthToken(data.token)
        setRefreshToken(data.refreshToken)
        resolve(true)
      })
      .catch((error) => reject(error))
      .finally(() => {
        refreshPromise = null
      })
  })

  return refreshPromise
}

/** The shared, app-wide Axios instance. */
export const apiClient: AxiosInstance = createApiClient(
  import.meta.env.VITE_API_BASE_URL || '/api'
)

/**
 * Typed convenience wrapper around the shared client. Always returns the
 * unwrapped payload (`ApiResponse<T>.data`) for the happy path; rejects with
 * an `ApiError` otherwise.
 */
export async function request<T>(config: AppRequestConfig): Promise<T> {
  const response = await apiClient.request<ApiResponse<T>, AxiosResponse<T>>(config)
  return response.data as T
}

export const http = {
  get: <T>(url: string, config: AppRequestConfig = {}) => request<T>({ ...config, url, method: 'GET' }),
  delete: <T>(url: string, config: AppRequestConfig = {}) =>
    request<T>({ ...config, url, method: 'DELETE' }),
  post: <T, D = unknown>(url: string, data?: D, config: AppRequestConfig = {}) =>
    request<T>({ ...config, url, method: 'POST', data }),
  put: <T, D = unknown>(url: string, data?: D, config: AppRequestConfig = {}) =>
    request<T>({ ...config, url, method: 'PUT', data }),
  patch: <T, D = unknown>(url: string, data?: D, config: AppRequestConfig = {}) =>
    request<T>({ ...config, url, method: 'PATCH', data })
}
