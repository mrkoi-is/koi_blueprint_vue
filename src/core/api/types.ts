/**
 * Canonical API envelope returned by the backend.
 *
 * The shape mirrors what the AGENTS.md contract mandates and is what the
 * centralized Axios client unwraps via response interceptors. All domain
 * `api.ts` modules SHOULD type their calls as `request<T>` so they receive
 * `data: T` directly and never touch the envelope themselves.
 */
export interface ApiResponse<T = unknown> {
  /** Business status code. `"OK"` indicates success; anything else is an error. */
  code: string
  /** Human-readable message. May be displayed to end users. */
  message: string
  /** The actual payload. */
  data: T
  /** Trace id for support / observability. */
  requestId?: string
}

/** Page envelope for list endpoints. */
export interface PageResult<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

/** A typed error thrown by the centralized client when a request fails. */
export class ApiError extends Error {
  readonly code: string
  readonly status: number
  readonly requestId?: string

  constructor(params: { code: string; message: string; status: number; requestId?: string }) {
    super(params.message)
    this.name = 'ApiError'
    this.code = params.code
    this.status = params.status
    this.requestId = params.requestId
  }
}
