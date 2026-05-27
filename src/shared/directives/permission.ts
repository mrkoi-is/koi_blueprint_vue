/**
 * 按钮级权限自定义指令。
 *
 * 用法：
 *   <a-button v-permission="['SUPER_ADMIN']">删除</a-button>
 *
 * 如果当前用户不具备指定角色，元素将从 DOM 中移除。
 */
import type { Directive } from 'vue'
import { useAuthStore } from '@/modules/auth/store'

export const vPermission: Directive<HTMLElement, string[]> = {
  mounted(el, binding) {
    const auth = useAuthStore()
    const requiredRoles = binding.value
    if (!requiredRoles || requiredRoles.length === 0) return
    if (!auth.hasAnyRole(requiredRoles)) {
      el.parentNode?.removeChild(el)
    }
  },
  updated(el, binding) {
    const auth = useAuthStore()
    const requiredRoles = binding.value
    if (!requiredRoles || requiredRoles.length === 0) return
    if (!auth.hasAnyRole(requiredRoles)) {
      el.parentNode?.removeChild(el)
    }
  }
}
