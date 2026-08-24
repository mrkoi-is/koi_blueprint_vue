/**
 * 类型安全、异常安全的 `window.localStorage` 封装工具。
 *
 * - 自动进行 JSON 序列化与反序列化。
 * - 捕获配额超限或序列化异常，安全降级返回 `null` 而不中断应用。
 * - 统一添加 `app:` 命名空间前缀，避免与其他应用的存储键冲突。
 */

const NAMESPACE = 'app:'

function key(name: string): string {
  return name.startsWith(NAMESPACE) ? name : `${NAMESPACE}${name}`
}

/** 本地持久化存储工具对象。 */
export const storage = {
  /**
   * 获取并解析指定键的存储值。
   *
   * @param name 存储键名（无需手动携带前缀）
   */
  get<T>(name: string): T | null {
    try {
      const raw = window.localStorage.getItem(key(name))
      return raw === null ? null : (JSON.parse(raw) as T)
    } catch {
      return null
    }
  },

  /**
   * 存储指定键值对（自动 JSON 序列化）。
   *
   * @param name 存储键名
   * @param value 存储值
   * @returns 仅当写入值可立即读回时返回 `true`
   */
  set<T>(name: string, value: T): boolean {
    try {
      const serialized = JSON.stringify(value)
      if (serialized === undefined) return false
      window.localStorage.setItem(key(name), serialized)
      return window.localStorage.getItem(key(name)) === serialized
    } catch {
      return false
    }
  },

  /**
   * 移除指定存储键。
   *
   * @param name 存储键名
   */
  remove(name: string): void {
    try {
      window.localStorage.removeItem(key(name))
    } catch {
      /* 静默处理移除异常 */
    }
  }
}
