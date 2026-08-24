import type { Router } from 'vue-router'
import { useAuthStore } from '@/modules/auth/store'

const APP_TITLE = import.meta.env.VITE_APP_TITLE || 'App'

/**
 * 注册全局路由导航守卫（认证校验、动态路由加载、权限校验与标题更新）。
 *
 * @param router Vue Router 实例
 */
export function registerRouterGuards(router: Router): void {
  router.beforeEach(async (to) => {
    const auth = useAuthStore()
    const requiresAuth = to.meta.requiresAuth ?? true

    if (requiresAuth) {
      let restoredSession = false
      if (!auth.isAuthenticated) {
        try {
          restoredSession = await auth.restoreSession(router)
        } catch {
          if (auth.isAuthenticated) {
            if (to.meta.skipAuthorizationBootstrap) return true
            return {
              name: 'authorization-unavailable',
              query: { redirect: to.fullPath }
            }
          }
        }
      }
      if (!auth.isAuthenticated) {
        return { name: 'login', query: { redirect: to.fullPath } }
      }

      if (to.meta.skipAuthorizationBootstrap) return true

      // 确保动态路由已加载（页面刷新场景）
      try {
        await auth.loadDynamicRoutes(router, restoredSession)
      } catch {
        return {
          name: 'authorization-unavailable',
          query: { redirect: to.fullPath }
        }
      }

      if (to.name === 'layout-root' && router.hasRoute('dyn:dashboard')) {
        return { name: 'dyn:dashboard', replace: true }
      }

      if (to.name === 'not-found' && router.resolve(to.fullPath).name !== 'not-found') {
        return { path: to.fullPath, replace: true }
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
