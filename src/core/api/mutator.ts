import type { AxiosRequestConfig } from 'axios'
import { apiClient, isApiEnvelope, reportApiError, type RequestExtras } from './client'
import { ApiError } from './types'

type Headers = { readonly 'X-Koi-Trace': string; readonly 'X-Koi-Parent': string }
let nextHeaders: Headers | undefined

/** 仅包住一个同步构造请求的生成函数。请求配置在首个 await 前复制，不跨异步任务共享。 */
export function traceGeneratedRequest<T>(headers: Headers, invoke: () => Promise<T>): Promise<T> {
  const previous = nextHeaders
  nextHeaders = headers
  try {
    return invoke()
  } finally {
    nextHeaders = previous
  }
}

type GeneratedRequestPolicy = Pick<
  RequestExtras,
  'skipAuth' | 'skipAuthRefresh' | 'silent' | 'skipRetry' | 'useLogoutCredentials'
>

const PROTECTED_POLICY: GeneratedRequestPolicy = {
  skipAuth: false,
  skipAuthRefresh: false,
  silent: false
}

const PUBLIC_AUTH_POLICY: GeneratedRequestPolicy = {
  skipAuth: true,
  skipAuthRefresh: true,
  skipRetry: true,
  silent: true
}

const LOGOUT_POLICY: GeneratedRequestPolicy = {
  skipAuth: false,
  skipAuthRefresh: true,
  skipRetry: true,
  useLogoutCredentials: true,
  silent: false
}

/**
 * Orval 代码生成专属自定义请求 Mutator。
 *
 * 将每个生成的接口请求代理到集中式 `apiClient`，并在业务状态码非 OK 时统一转换为
 * `ApiError` 抛出。认证策略由 Orval 的 operationId 覆盖显式选择，不在运行时猜测 URL。
 *
 * @param config Axios 请求配置对象
 */
async function requestWithPolicy<T>(
  config: AxiosRequestConfig,
  policy: GeneratedRequestPolicy
): Promise<T> {
  const trace = nextHeaders
  nextHeaders = undefined
  const requestConfig = {
    ...config,
    ...(trace ? { headers: { ...config.headers, ...trace } } : {}),
    ...policy,
    rawResponse: true
  } as AxiosRequestConfig & RequestExtras

  const response = await apiClient.request<T>(requestConfig)
  const envelope = response.data as unknown

  if (!isApiEnvelope(envelope) || envelope.code !== 'OK') {
    const error = new ApiError({
      code: isApiEnvelope(envelope) ? envelope.code : 'UNKNOWN',
      message: isApiEnvelope(envelope) ? envelope.message : 'Unexpected response shape',
      status: response.status,
      details: isApiEnvelope(envelope) ? envelope.details : undefined,
      requestId: isApiEnvelope(envelope) ? envelope.requestId : undefined
    })
    reportApiError(requestConfig, error)
    throw error
  }

  return response.data
}

/** 默认受保护操作策略。 */
export function generatedRequest<T>(config: AxiosRequestConfig): Promise<T> {
  return requestWithPolicy<T>(config, PROTECTED_POLICY)
}

/** 登录与刷新操作策略：不附带 Bearer、不进入 401 刷新、由调用方拥有错误展示。 */
export function publicAuthGeneratedRequest<T>(config: AxiosRequestConfig): Promise<T> {
  return requestWithPolicy<T>(config, PUBLIC_AUTH_POLICY)
}

/** 登出操作策略：携带撤销凭据，但不允许 401 触发刷新。 */
export function logoutGeneratedRequest<T>(config: AxiosRequestConfig): Promise<T> {
  return requestWithPolicy<T>(config, LOGOUT_POLICY)
}

export default generatedRequest
