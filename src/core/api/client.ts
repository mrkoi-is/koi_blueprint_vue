import { observations } from '../observations'
import axios, {
  type AxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig
} from 'axios'
import axiosRetry, { type IAxiosRetryConfig } from 'axios-retry'
import { apiNotifier } from './notifier'
import { ApiError, type ApiResponse } from './types'

export interface RequestExtras {
  /** 是否跳过携带内存中的 Access Token。 */
  skipAuth?: boolean
  /** 是否跳过 401 自动刷新 Token 流程。 */
  skipAuthRefresh?: boolean
  /** 是否静默请求（不弹出全局错误通知）。 */
  silent?: boolean
  /** 是否显式禁止 axios-retry；认证 Cookie 操作必须启用。 */
  skipRetry?: boolean
  /** 是否消费登出前保留的一次性 Bearer/CSRF 凭据。仅登出 operation 策略可启用。 */
  useLogoutCredentials?: boolean
  /** 是否保留后端原始响应信封结构（供生成客户端使用）。 */
  rawResponse?: boolean
  /** 内部保护标志，限制失败请求最多重放一次。 */
  authRetry?: boolean
  /** 内部会话纪元标识，记录请求发出时的会话版本。 */
  authSessionEpoch?: number
  /** 内部来源标识；跨来源绝对 URL 不参与主 API 的认证生命周期。 */
  apiOriginRequest?: boolean
}

export interface ApiClientOptions {
  /** 测试/遥测重试延迟钩子；重试次数与策略仍由集中式策略统一控制。 */
  retryDelay?: IAxiosRetryConfig['retryDelay']
}

type AppRequestConfig<D = unknown> = AxiosRequestConfig<D> & RequestExtras
type InternalAppRequestConfig = InternalAxiosRequestConfig &
  RequestExtras & { responseUnwrapped?: boolean; koiAttempt?: number; koiParent?: string }
type ApiEnvelopeResponse = AxiosResponse<ApiResponse<unknown>>

const CSRF_COOKIE_NAME = 'koi_csrf'
const CSRF_HEADER_NAME = 'X-CSRF-Token'
const SAFE_RETRY_METHODS = new Set(['get', 'head', 'options'])
const RETRYABLE_STATUS_CODES = new Set([408, 429, 502, 503, 504])

let authToken: string | null = null
let authSessionEpoch = 0
let logoutCredentialSnapshot: { accessToken: string | null; csrfToken: string | null } | null = null
let logoutCredentialsPending = false

/** 获取当前内存中存储的 Access Token。 */
export function getAuthToken(): string | null {
  return authToken
}

/** 设置内存中的 Access Token。 */
export function setAuthToken(token: string | null): void {
  authToken = token
}

/**
 * 原子替换为一个由显式登录建立的新认证会话。
 *
 * 与 `clearAuthState()` 不同，此操作会使旧请求纪元失效并丢弃登出快照，但不会删除登录
 * 响应刚写入的 Refresh/CSRF Cookie，也不会保留 logout-pending 状态。
 */
export function replaceAuthSession(token: string): void {
  authSessionEpoch += 1
  logoutCredentialSnapshot = null
  logoutCredentialsPending = false
  setAuthToken(token)
}

/** 获取当前的会话纪元版本号。 */
export function getAuthSessionEpoch(): number {
  return authSessionEpoch
}

/** 清除登出单次凭据快照与可读 CSRF Cookie。 */
export function clearLogoutCredentials(): void {
  logoutCredentialSnapshot = null
  logoutCredentialsPending = false
  if (typeof document !== 'undefined') {
    try {
      document.cookie = `${CSRF_COOKIE_NAME}=; Max-Age=0; Path=/; SameSite=Strict`
    } catch {
      // 浏览器拒绝 Cookie 写入时仍必须完成内存凭据清理。
    }
  }
}

/** 清理内存中的认证状态；远端登出时可暂存一次性凭据并延后清理 CSRF Cookie。 */
export function clearAuthState(
  options: { preserveLogoutCredentials?: boolean; preserveSharedCSRF?: boolean } = {}
): void {
  if (options.preserveLogoutCredentials) {
    logoutCredentialsPending = true
    logoutCredentialSnapshot = {
      accessToken: authToken,
      csrfToken: getCSRFToken()
    }
  } else {
    logoutCredentialSnapshot = null
    logoutCredentialsPending = options.preserveSharedCSRF === true
  }
  authSessionEpoch += 1
  setAuthToken(null)
  if (!options.preserveLogoutCredentials && !options.preserveSharedCSRF) {
    clearLogoutCredentials()
  }
}

export type AuthRefreshHandler = () => Promise<boolean>
export type AuthInvalidationHandler = () => void | Promise<void>

let authRefreshHandler: AuthRefreshHandler | null = null
let authInvalidationHandler: AuthInvalidationHandler | null = null
let refreshPromise: { epoch: number; promise: Promise<boolean> } | null = null

/**
 * 注册 Token 刷新与会话失效处理器。
 *
 * @param handler 刷新 Token 的异步回调
 * @param invalidationHandler 会话失效时的清理回调
 */
export function setAuthRefreshHandler(
  handler: AuthRefreshHandler | null,
  invalidationHandler?: AuthInvalidationHandler | null
): void {
  authRefreshHandler = handler
  if (invalidationHandler !== undefined) authInvalidationHandler = invalidationHandler
}

/** 从 Cookie 中读取 koi_csrf 校验凭据。 */
export function getCSRFToken(): string | null {
  if (typeof document === 'undefined') return null
  try {
    const prefix = `${CSRF_COOKIE_NAME}=`
    const cookie = document.cookie
      .split(';')
      .map((item) => item.trim())
      .find((item) => item.startsWith(prefix))
    if (!cookie) return null
    return decodeURIComponent(cookie.slice(prefix.length)) || null
  } catch {
    return null
  }
}

/** 执行会话刷新（自动合并并发请求）。 */
export function refreshAuthSession(): Promise<boolean> {
  const epoch = authSessionEpoch
  if (refreshPromise?.epoch === epoch) return refreshPromise.promise
  if (!authRefreshHandler) return Promise.resolve(false)

  const promise = Promise.resolve()
    .then(() => authRefreshHandler?.() ?? false)
    .then((success) => (epoch === authSessionEpoch ? success : false))
    .finally(() => {
      if (refreshPromise?.promise === promise) refreshPromise = null
    })
  refreshPromise = { epoch, promise }
  return promise
}

function resolveTrustedApiOrigin(baseURL: string): string | null {
  try {
    const browserUrl = typeof window === 'undefined' ? undefined : window.location.href
    const apiBaseUrl = new URL(baseURL, browserUrl)
    return ['http:', 'https:'].includes(apiBaseUrl.protocol) ? apiBaseUrl.origin : null
  } catch {
    return null
  }
}

function targetsApiOrigin(
  config: InternalAxiosRequestConfig,
  trustedApiOrigin: string | null
): boolean {
  const target = config.url
  if (!target || !trustedApiOrigin) return false

  try {
    const browserUrl = typeof window === 'undefined' ? undefined : window.location.href
    const requestBaseUrl = config.baseURL
      ? new URL(config.baseURL, browserUrl)
      : browserUrl
        ? new URL(browserUrl)
        : null
    if (!requestBaseUrl) return false

    const targetUrl = new URL(target, requestBaseUrl)
    return ['http:', 'https:'].includes(targetUrl.protocol) && targetUrl.origin === trustedApiOrigin
  } catch {
    return false
  }
}

function consumeLogoutCredentialSnapshot(config: InternalAppRequestConfig): {
  accessToken: string | null
  csrfToken: string | null
} | null {
  if (!config.useLogoutCredentials || !logoutCredentialSnapshot) return null

  const snapshot = {
    accessToken: logoutCredentialSnapshot.accessToken,
    // 登出可能排在另一个标签的登录/刷新之后执行，必须使用取得 Cookie 锁时的最新证明。
    csrfToken: getCSRFToken() ?? logoutCredentialSnapshot.csrfToken
  }
  logoutCredentialSnapshot = null
  return snapshot
}

function addRequestHeaders(
  config: InternalAxiosRequestConfig,
  trustedApiOrigin: string | null
): InternalAxiosRequestConfig {
  const extras = config as InternalAppRequestConfig
  const isApiOrigin = targetsApiOrigin(config, trustedApiOrigin)
  extras.apiOriginRequest = isApiOrigin
  if (!isApiOrigin) {
    extras.skipAuth = true
    extras.skipAuthRefresh = true
    config.withCredentials = false
    return config
  }

  const logoutSnapshot = isApiOrigin ? consumeLogoutCredentialSnapshot(extras) : null
  if (!extras.skipAuth && isApiOrigin) {
    extras.authSessionEpoch ??= getAuthSessionEpoch()
    const token = logoutSnapshot?.accessToken ?? getAuthToken()
    if (token) config.headers.set('Authorization', `Bearer ${token}`)
  }

  const method = config.method?.toUpperCase()
  if (isApiOrigin && method && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrfToken =
      logoutSnapshot?.csrfToken ?? (logoutCredentialsPending ? null : getCSRFToken())
    if (csrfToken) config.headers.set(CSRF_HEADER_NAME, csrfToken)
  }
  return config
}

function unwrapApiResponse(response: ApiEnvelopeResponse): ApiEnvelopeResponse {
  const config = response.config as InternalAppRequestConfig
  const envelope = response.data
  if (config.responseUnwrapped) return response
  if (config.apiOriginRequest === false) return response

  if (!isApiEnvelope(envelope) || envelope.code !== 'OK') {
    const apiError = new ApiError({
      code: isApiEnvelope(envelope) ? envelope.code : 'UNKNOWN',
      message: isApiEnvelope(envelope) ? envelope.message : 'Unexpected response shape',
      status: response.status,
      details: isApiEnvelope(envelope) ? envelope.details : undefined,
      requestId: isApiEnvelope(envelope) ? envelope.requestId : undefined
    })
    reportApiError(config, apiError)
    throw apiError
  }

  if (config.rawResponse) return response

  config.responseUnwrapped = true
  response.data = envelope.data as never
  return response
}

function toApiError(error: AxiosError<ApiResponse<unknown>>): ApiError {
  const envelope = isApiEnvelope(error.response?.data) ? error.response.data : undefined
  const malformedResponse = error.response !== undefined && envelope === undefined
  return new ApiError({
    code: envelope?.code ?? (malformedResponse ? 'UNKNOWN' : (error.code ?? 'NETWORK_ERROR')),
    message:
      envelope?.message ??
      (malformedResponse ? 'Unexpected response shape' : (error.message ?? 'Network error')),
    status: error.response?.status ?? 0,
    details: envelope?.details,
    requestId: envelope?.requestId
  })
}

/** 判断响应对象是否符合标准 API 响应信封结构。 */
export function isApiEnvelope(value: unknown): value is ApiResponse<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { code?: unknown }).code === 'string' &&
    typeof (value as { message?: unknown }).message === 'string' &&
    typeof (value as { requestId?: unknown }).requestId === 'string' &&
    Object.prototype.hasOwnProperty.call(value, 'data')
  )
}

/** 上报 API 异常通知（支持通过 silent 配置静默跳过）。 */
export function reportApiError(config: RequestExtras, error: ApiError): void {
  if (config.silent) return
  try {
    apiNotifier.error(error.message)
  } catch {
    // 全局通知渲染失败不得吞掉或替换原始 API 错误。
  }
}

async function retryAfterRefresh(
  instance: AxiosInstance,
  error: AxiosError<ApiResponse<unknown>>,
  config: AppRequestConfig
): Promise<AxiosResponse<unknown> | null> {
  if (config.authRetry || config.skipAuthRefresh) return null
  let success = false
  try {
    success = await refreshAuthSession()
  } catch {
    // 刷新失败由原始请求的认证失败流程统一处理。
  }
  if (!success || !error.config) return null

  return instance.request<unknown, AxiosResponse<unknown>>({
    ...error.config,
    authRetry: true
  } as AppRequestConfig)
}

let unauthorizedNavigationHandler: (() => void) | null = null

/** 设置未授权时的前端页面导航处理器。 */
export function setUnauthorizedNavigationHandler(handler: (() => void) | null): void {
  unauthorizedNavigationHandler = handler
}

function getLoginPath(): string {
  if (typeof window === 'undefined') return '/login'
  const baseUrl = new URL(import.meta.env.BASE_URL || '/', window.location.origin)
  const basePath = baseUrl.pathname.endsWith('/') ? baseUrl.pathname : `${baseUrl.pathname}/`
  return `${basePath}login`
}

function redirectToLogin(): void {
  if (unauthorizedNavigationHandler) {
    unauthorizedNavigationHandler()
    return
  }

  if (typeof window !== 'undefined') {
    const loginPath = getLoginPath()
    if (window.location.pathname !== loginPath) window.location.assign(loginPath)
  }
}

async function rejectApiError(
  instance: AxiosInstance,
  error: AxiosError<ApiResponse<unknown>> | ApiError
): Promise<AxiosResponse<unknown>> {
  if (error instanceof ApiError) return Promise.reject(error)

  const config = (error.config ?? {}) as AppRequestConfig
  const apiError = toApiError(error)

  if (config.apiOriginRequest === false) return Promise.reject(apiError)

  if (apiError.status === 401 && !config.skipAuth) {
    if (
      config.authSessionEpoch !== undefined &&
      config.authSessionEpoch !== getAuthSessionEpoch()
    ) {
      return Promise.reject(apiError)
    }

    const retryResponse = await retryAfterRefresh(instance, error, config)
    if (retryResponse) return retryResponse

    if (
      config.authSessionEpoch !== undefined &&
      config.authSessionEpoch !== getAuthSessionEpoch()
    ) {
      return Promise.reject(apiError)
    }

    if (authInvalidationHandler) await authInvalidationHandler()
    else clearAuthState()
    redirectToLogin()
  }

  reportApiError(config, apiError)
  return Promise.reject(apiError)
}

function shouldRetry(error: AxiosError): boolean {
  const config = error.config
  if (!config || config.signal?.aborted || axios.isCancel(error)) return false
  if ((config as AppRequestConfig).skipRetry) return false

  const method = config.method?.toLowerCase()
  if (!method || !SAFE_RETRY_METHODS.has(method)) return false

  const status = error.response?.status
  if (status === 401) return false
  return error.response === undefined || RETRYABLE_STATUS_CODES.has(status ?? 0)
}

/** 在重试逻辑之前结束每次尝试。每次请求保留原父跨度，跨来源请求不携带内部追踪头。 */
function trackAttempts(instance: AxiosInstance, trustedApiOrigin: string | null): void {
  const active = new WeakMap<object, ReturnType<typeof observations.begin>>()
  instance.interceptors.request.use((config) => {
    if (!targetsApiOrigin(config, trustedApiOrigin)) {
      config.headers.delete(['X-Koi-Trace', 'X-Koi-Parent', 'X-Koi-Attempt'])
      return config
    }
    const ctx = config as InternalAppRequestConfig
    ctx.koiAttempt = (ctx.koiAttempt ?? 0) + 1
    ctx.koiParent ??= String(config.headers.get('X-Koi-Parent') ?? '')
    const span = observations.begin(
      'http.request',
      String(config.headers.get('X-Koi-Trace') ?? ''),
      ctx.koiParent,
      ctx.koiAttempt
    )
    config.headers.set('X-Koi-Parent', span.span)
    config.headers.set('X-Koi-Attempt', String(ctx.koiAttempt))
    config.headers.set('X-Koi-Trace', span.id)
    active.set(config, span)
    return config
  })
  instance.interceptors.response.use(
    (response) => {
      active.get(response.config)?.finish()
      active.delete(response.config)
      return response
    },
    (error: unknown) => {
      if (axios.isAxiosError(error) && error.config) {
        active.get(error.config)?.finish(axios.isCancel(error) ? 'cancelled' : 'failed')
        active.delete(error.config)
      }
      return Promise.reject(error)
    }
  )
}

function installRetryPolicy(instance: AxiosInstance, options: ApiClientOptions): void {
  axiosRetry(instance, {
    retries: 2,
    shouldResetTimeout: true,
    retryCondition: shouldRetry,
    retryDelay:
      options.retryDelay ??
      ((retryCount, error) => axiosRetry.exponentialDelay(retryCount, error, 250))
  })
}

function installInterceptors(instance: AxiosInstance, trustedApiOrigin: string | null): void {
  instance.interceptors.request.use((config) => addRequestHeaders(config, trustedApiOrigin))
  instance.interceptors.response.use(unwrapApiResponse, (error: AxiosError<ApiResponse<unknown>>) =>
    rejectApiError(instance, error)
  )
}

/**
 * 创建并配置通用 Axios 客户端实例。
 *
 * @param baseURL API 基础路径
 * @param options 可选配置项
 */
export function createApiClient(baseURL: string, options: ApiClientOptions = {}): AxiosInstance {
  // 信任边界在实例创建时冻结；单请求 baseURL 覆盖只能改变目标，不能扩展可信来源。
  const trustedApiOrigin = resolveTrustedApiOrigin(baseURL)
  const instance = axios.create({
    baseURL,
    timeout: 20_000,
    withCredentials: true,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json'
    }
  })
  // axios-retry 必须在错误被规范化为 ApiError 之前捕获原始 AxiosError。
  trackAttempts(instance, trustedApiOrigin)
  installRetryPolicy(instance, options)
  installInterceptors(instance, trustedApiOrigin)
  return instance
}

/** 默认的集中式 Axios API 客户端。 */
export const apiClient: AxiosInstance = createApiClient(
  import.meta.env.VITE_API_BASE_URL || '/api/v1'
)

/**
 * 集中式底层请求函数。
 *
 * @param config 请求配置项
 */
export async function request<T>(config: AppRequestConfig): Promise<T> {
  const response = await apiClient.request<ApiResponse<T>, AxiosResponse<T>>(config)
  return response.data as T
}

/** 便捷 HTTP 方法集合。 */
export const http = {
  get: <T>(url: string, config: AppRequestConfig = {}) =>
    request<T>({ ...config, url, method: 'GET' }),
  delete: <T>(url: string, config: AppRequestConfig = {}) =>
    request<T>({ ...config, url, method: 'DELETE' }),
  post: <T, D = unknown>(url: string, data?: D, config: AppRequestConfig = {}) =>
    request<T>({ ...config, url, method: 'POST', data }),
  put: <T, D = unknown>(url: string, data?: D, config: AppRequestConfig = {}) =>
    request<T>({ ...config, url, method: 'PUT', data }),
  patch: <T, D = unknown>(url: string, data?: D, config: AppRequestConfig = {}) =>
    request<T>({ ...config, url, method: 'PATCH', data })
}
