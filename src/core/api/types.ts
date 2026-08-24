/**
 * 后端响应标准信封结构的公共基础设施类型定义。
 *
 * OpenAPI 规范是接口 DTO 与生成响应结构的唯一事实来源。
 * 手写的基础设施客户端使用此泛型结构进行响应规范化，而生成的客户端保持类型化信封，
 * 直到业务模块适配器解包 `data`。
 */
export interface ApiResponse<T = unknown> {
  /** 业务状态码。`"OK"` 表示业务成功；其他均表示业务异常。 */
  code: string
  /** 可读的消息提示文本，可直接向终端用户展示。 */
  message: string
  /** 实际的业务数据载荷。 */
  data: T
  /** 失败请求时返回的可选机器可读错误上下文。 */
  details?: unknown
  /** 用于链路追踪与排查的可观测请求 ID。 */
  requestId: string
}

/** 集中式客户端在请求发生异常时抛出的结构化 API 错误类。 */
export class ApiError extends Error {
  readonly code: string
  readonly status: number
  readonly details?: unknown
  readonly requestId?: string

  constructor(params: {
    code: string
    message: string
    status: number
    details?: unknown
    requestId?: string
  }) {
    super(params.message)
    this.name = 'ApiError'
    this.code = params.code
    this.status = params.status
    this.details = params.details
    this.requestId = params.requestId
  }
}
