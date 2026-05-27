/**
 * 动态路由生成引擎。
 *
 * 核心职责：
 * 1. 将后端 `MenuItemRaw[]` 转换为 `RouteRecordRaw[]`
 * 2. 通过 `import.meta.glob` 自动解析组件路径（无需手动维护 componentMap）
 * 3. 运行时安全地添加/移除动态路由
 *
 * 参考：vue-vben-admin 的 `src/router/helper/routeHelper.ts`
 */

import type { RouteRecordRaw, Router } from 'vue-router'
import type { MenuItemRaw } from './types'

/**
 * 使用 `import.meta.glob` 收集所有模块视图组件。
 * Vite 会在编译时将匹配的文件路径收集为懒加载函数 map。
 * 键格式: `../../modules/dashboard/views/DashboardView.vue`
 */
const viewModules = import.meta.glob('../../modules/**/views/**/*.vue')

/** 动态路由的名称前缀，用于标记哪些路由是运行时注入的。 */
const DYNAMIC_ROUTE_PREFIX = 'dyn:'

/** 已注册的动态路由名称集合（用于去重和卸载）。 */
const registeredRouteNames = new Set<string>()

/**
 * 根据后端返回的 component 路径字符串解析对应的 Vue 组件。
 *
 * @param componentPath - 相对于 `modules/` 的路径，如 `"dashboard/views/DashboardView"`
 * @returns 懒加载组件函数，找不到时降级到 ErrorPage
 */
function resolveComponent(componentPath: string): () => Promise<unknown> {
  // import.meta.glob 的键是相对于当前文件的路径
  const normalised = componentPath.endsWith('.vue') ? componentPath : `${componentPath}.vue`
  const key = `../../modules/${normalised}`

  if (viewModules[key]) {
    return viewModules[key] as () => Promise<unknown>
  }

  // 降级：找不到组件时显示错误页
  console.warn(`[dynamic-routes] Component not found: ${componentPath}, falling back to ErrorPage`)
  return () => import('@/shared/components/ErrorPage.vue')
}

/**
 * 将后端菜单数据递归转换为 Vue Router 路由配置。
 *
 * @param menus - 后端返回的菜单数据
 * @param roles - 当前用户的角色列表（用于过滤无权限的路由）
 */
export function generateDynamicRoutes(
  menus: MenuItemRaw[],
  roles: string[]
): RouteRecordRaw[] {
  return menus
    .filter((menu) => {
      // 如果菜单指定了角色要求，检查当前用户是否拥有
      if (menu.roles && menu.roles.length > 0) {
        return menu.roles.some((role) => roles.includes(role))
      }
      return true
    })
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((menu): RouteRecordRaw => {
      const routeName = `${DYNAMIC_ROUTE_PREFIX}${menu.name}`

      const route: RouteRecordRaw = {
        path: menu.path,
        name: routeName,
        meta: {
          title: menu.title,
          icon: menu.icon,
          roles: menu.roles,
          hidden: menu.hidden,
          order: menu.order,
          requiresAuth: true
        }
      } as RouteRecordRaw

      // 有子菜单 → 当作 layout 容器，redirect 到第一个子路由
      if (menu.children && menu.children.length > 0) {
        route.redirect = menu.redirect
        route.children = generateDynamicRoutes(menu.children, roles)
        // 容器路由不需要 component（使用 RouterView），除非显式指定
        if (menu.component) {
          route.component = resolveComponent(menu.component)
        }
      } else if (menu.component) {
        route.component = resolveComponent(menu.component)
      }

      return route
    })
}

/**
 * 将生成的动态路由安全地添加到 router 实例中。
 *
 * - 路由作为 BasicLayout 的子路由注入
 * - 自动跳过已注册的路由（避免重复）
 * - 记录已注册的路由名用于后续卸载
 *
 * @param router - Vue Router 实例
 * @param routes - 由 `generateDynamicRoutes` 生成的路由列表
 * @param parentName - 父路由名称（默认挂载到根 layout）
 */
export function addDynamicRoutes(
  router: Router,
  routes: RouteRecordRaw[],
  parentName = 'layout-root'
): void {
  for (const route of routes) {
    const name = route.name as string
    if (registeredRouteNames.has(name)) continue

    router.addRoute(parentName, route)
    registeredRouteNames.add(name)
  }
}

/**
 * 移除所有动态注册的路由（通常在登出时调用）。
 */
export function resetDynamicRoutes(router: Router): void {
  for (const name of registeredRouteNames) {
    if (router.hasRoute(name)) {
      router.removeRoute(name)
    }
  }
  registeredRouteNames.clear()
}

/**
 * 检查动态路由是否已加载。
 */
export function hasDynamicRoutes(): boolean {
  return registeredRouteNames.size > 0
}
