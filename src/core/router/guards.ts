import type { Router } from 'vue-router'
import { isDynamicRouteRegistered } from '@/core/router/dynamic'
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

      if (to.name === 'layout-root') {
        const landingRouteName = auth.landingRouteName
        if (landingRouteName && router.hasRoute(landingRouteName)) {
          return { name: landingRouteName, replace: true }
        }
      }

      if (to.name === 'not-found') {
        const rematched = router.resolve(to.fullPath)
        const rematchedName = typeof rematched.name === 'string' ? rematched.name : undefined
        // 仅当重匹配结果是静态路由或当前注册表内的动态路由时才重新导航；
        // 物理残留但已被隔离的动态路由不得形成 not-found ↔ 孤儿重定向循环。
        const rematchedAllowed =
          rematchedName !== undefined &&
          (!rematchedName.startsWith('dyn:') || isDynamicRouteRegistered(router, rematchedName))
        if (rematched.name !== 'not-found' && rematchedAllowed) {
          return { path: to.fullPath, replace: true }
        }
      }

      // 动态路由必须来自当前会话注册表；卸载失败残留的孤儿路由一律按不存在处理。
      if (
        typeof to.name === 'string' &&
        to.name.startsWith('dyn:') &&
        !isDynamicRouteRegistered(router, to.name)
      ) {
        return {
          name: 'not-found',
          params: { pathMatch: to.fullPath.split('/').filter(Boolean) },
          replace: true
        }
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
      const landingRouteName = auth.landingRouteName
      if (landingRouteName && router.hasRoute(landingRouteName)) {
        return { name: landingRouteName }
      }
      return { path: '/' }
    }

    return true
  })

  router.afterEach((to) => {
    const fragment = to.meta.title
    document.title = fragment ? `${fragment} · ${APP_TITLE}` : APP_TITLE
  })
}
