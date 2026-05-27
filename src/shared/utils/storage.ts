/**
 * Typed, exception-safe wrapper around `window.localStorage`.
 *
 * - Always JSON-encodes/decodes.
 * - Never throws on quota/serialization errors; returns `null` instead.
 * - Centralizes the storage namespace so a single `app:` prefix is enforced.
 */

const NAMESPACE = 'app:'

function key(name: string): string {
  return name.startsWith(NAMESPACE) ? name : `${NAMESPACE}${name}`
}

export const storage = {
  get<T>(name: string): T | null {
    try {
      const raw = window.localStorage.getItem(key(name))
      return raw === null ? null : (JSON.parse(raw) as T)
    } catch {
      return null
    }
  },

  set<T>(name: string, value: T): void {
    try {
      window.localStorage.setItem(key(name), JSON.stringify(value))
    } catch {
      /* swallow quota / serialization errors */
    }
  },

  /**
   * 读取原始字符串值（不经过 JSON 反序列化）。
   * 适用于 JWT token 等本身就是字符串的值。
   */
  getRaw(name: string): string | null {
    try {
      return window.localStorage.getItem(key(name))
    } catch {
      return null
    }
  },

  /**
   * 写入原始字符串值（不经过 JSON 序列化）。
   * 适用于 JWT token 等本身就是字符串的值。
   */
  setRaw(name: string, value: string): void {
    try {
      window.localStorage.setItem(key(name), value)
    } catch {
      /* swallow quota errors */
    }
  },

  remove(name: string): void {
    try {
      window.localStorage.removeItem(key(name))
    } catch {
      /* ignore */
    }
  }
}
