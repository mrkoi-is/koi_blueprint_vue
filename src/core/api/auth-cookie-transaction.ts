export type AuthCookieOperation = 'login' | 'refresh' | 'logout'

const AUTH_COOKIE_LOCK_NAME = 'koi-auth-cookie-transaction'
const AUTH_COOKIE_TRANSACTION_UNAVAILABLE =
  'Authentication Cookie transaction requires the Web Locks API.'

function getLockManager(): LockManager | null {
  try {
    if (typeof navigator === 'undefined' || !navigator.locks) return null
    return navigator.locks
  } catch {
    return null
  }
}

/**
 * 串行执行会写入共享认证 Cookie 的登录、刷新与登出请求。
 *
 * Web Locks 为明确的浏览器支持基线。锁请求会在本函数返回前同步进入同源队列，实际任务
 * 延迟到微任务执行；若 API 不可用，则在发出 HTTP 请求前安全失败，不做无锁降级。
 */
export function runAuthCookieTransaction<T>(
  _operation: AuthCookieOperation,
  task: () => Promise<T>
): Promise<T> {
  const locks = getLockManager()
  if (!locks) throw new Error(AUTH_COOKIE_TRANSACTION_UNAVAILABLE)

  return locks.request(AUTH_COOKIE_LOCK_NAME, { mode: 'exclusive' }, () =>
    Promise.resolve().then(task)
  )
}
