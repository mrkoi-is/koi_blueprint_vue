/**
 * 权限检查组合式函数。
 *
 * 用法：
 *   const { hasPermission } = usePermission()
 *   if (hasPermission(['ADMIN'])) { ... }
 */
import { useAuthStore } from '@/modules/auth/store'

export function usePermission() {
  const auth = useAuthStore()

  /** 判断当前用户是否拥有指定角色中的任意一个。 */
  function hasPermission(roles: string[]): boolean {
    return auth.hasAnyRole(roles)
  }

  return { hasPermission }
}
