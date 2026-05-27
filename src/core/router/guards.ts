import type { Router } from 'vue-router'
import { useAuthStore } from '@/modules/auth/store'

const APP_TITLE = import.meta.env.VITE_APP_TITLE || 'App'

export function registerRouterGuards(router: Router): void {
  router.beforeEach(async (to) => {
    const auth = useAuthStore()
    const requiresAuth = to.meta.requiresAuth ?? true

    if (requiresAuth) {
      if (!auth.isAuthenticated) {
        try {
          await auth.restoreSession(router)
        } catch {
          /* fall through to redirect */
        }
      }
      if (!auth.isAuthenticated) {
        return { name: 'login', query: { redirect: to.fullPath } }
      }

      // 确保动态路由已加载（页面刷新场景）
      try {
        await auth.loadDynamicRoutes(router)
      } catch {
        /* 路由加载失败时继续导航，避免死循环 */
      }

      // 如果目标路由在动态路由加载后才可用，重新导航
      if (!router.hasRoute(to.name as string)) {
        // 路由刚注册，用 replace 重新匹配
        return { ...to, replace: true }
      }

      if (to.meta.roles && !auth.hasAnyRole(to.meta.roles)) {
        return { name: 'forbidden' }
      }
    } else if (to.name === 'login' && auth.isAuthenticated) {
      return { name: 'dyn:dashboard' }
    }

    return true
  })

  router.afterEach((to) => {
    const fragment = to.meta.title
    document.title = fragment ? `${fragment} · ${APP_TITLE}` : APP_TITLE
  })
}
