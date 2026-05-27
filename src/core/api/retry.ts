import type { AxiosInstance, AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { ApiError } from './types'

/**
 * 请求重试配置。
 *
 * 当请求因网络错误或满足自定义条件而失败时，可按指数退避策略自动重试。
 */
export interface RetryConfig {
  /** 最大重试次数（默认 0，不重试）。 */
  count: number
  /** 初始延迟毫秒（默认 1000）。 */
  delay: number
  /** 指数退避因子（默认 2）。 */
  backoffFactor: number
  /** 可选条件判断是否重试（默认仅重试网络错误）。 */
  retryCondition?: (error: ApiError) => boolean
}

/** 默认重试条件：仅对网络错误（无 HTTP 状态码）进行重试。 */
function defaultRetryCondition(error: ApiError): boolean {
  return error.status === 0 || error.code === 'NETWORK_ERROR'
}

/** 附加到 InternalAxiosRequestConfig 上的重试运行时状态。 */
interface RetryState {
  /** 当前已重试次数。 */
  __retryCount?: number
  /** 原始重试配置。 */
  __retryConfig?: RetryConfig
}

/** 延迟指定毫秒。 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/**
 * 注册重试拦截器到 Axios 实例。
 *
 * 在响应错误拦截器中检测 retry 配置，若满足条件则按指数退避策略重试。
 * 必须在其他响应拦截器**之后**注册，以便在 ApiError 已构造后拦截。
 */
export function installRetryInterceptor(instance: AxiosInstance): void {
  instance.interceptors.response.use(
    (response: AxiosResponse) => response,
    async (error: unknown) => {
      // 仅处理 ApiError 类型
      if (!(error instanceof ApiError)) {
        return Promise.reject(error)
      }

      const apiError = error

      // 从配置中取出重试状态；需通过原始 axios config 传递
      const config = (apiError as ApiError & { config?: InternalAxiosRequestConfig & RetryState })
        .config
      if (!config) {
        return Promise.reject(apiError)
      }

      const retryConfig = config.__retryConfig
      if (!retryConfig || retryConfig.count <= 0) {
        return Promise.reject(apiError)
      }

      const currentCount = config.__retryCount ?? 0
      const condition = retryConfig.retryCondition ?? defaultRetryCondition

      if (currentCount >= retryConfig.count || !condition(apiError)) {
        return Promise.reject(apiError)
      }

      // 计算退避延迟
      const delayMs = retryConfig.delay * Math.pow(retryConfig.backoffFactor, currentCount)
      config.__retryCount = currentCount + 1

      await sleep(delayMs)

      return instance.request(config)
    }
  )
}
