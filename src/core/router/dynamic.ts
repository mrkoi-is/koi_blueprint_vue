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

/**
 * 每个 Router 实例各自维护动态路由注册表。
 *
 * HMR、单元测试或多应用挂载可能同时存在多个 Router。使用模块级全局 Set 会让后创建的
 * Router 误以为路由已经注册，从而漏装路由；WeakMap 同时避免延长 Router 生命周期。
 */
const registeredRouteNamesByRouter = new WeakMap<Router, Set<string>>()

function getRegisteredRouteNames(router: Router): Set<string> {
  let routeNames = registeredRouteNamesByRouter.get(router)
  if (!routeNames) {
    routeNames = new Set<string>()
    registeredRouteNamesByRouter.set(router, routeNames)
  }
  return routeNames
}

/**
 * 根据后端返回的 component 路径字符串解析对应的 Vue 组件。
 *
 * @param componentPath - 相对于 `modules/` 的路径，如 `"dashboard/views/DashboardView"`
 * @returns 懒加载组件函数；找不到时返回 undefined，由调用方安全拒绝该菜单项
 */
function resolveComponent(componentPath: string): (() => Promise<unknown>) | undefined {
  // import.meta.glob 的键是相对于当前文件的路径
  const normalised = componentPath.endsWith('.vue') ? componentPath : `${componentPath}.vue`
  const key = `../../modules/${normalised}`

  if (viewModules[key]) {
    return viewModules[key] as () => Promise<unknown>
  }

  console.warn(`[dynamic-routes] Component not found: ${componentPath}; route ignored`)
  return undefined
}

/** 将相对路径解析为从应用根开始的规范路由路径。 */
function resolveRoutePath(parentPath: string, path: string): string {
  if (path.startsWith('/')) return `/${path.split('/').filter(Boolean).join('/')}`

  return `/${[...parentPath.split('/'), ...path.split('/')].filter(Boolean).join('/')}`
}

function buildDynamicRoutes(
  menus: MenuItemRaw[],
  roles: string[],
  parentPath: string
): RouteRecordRaw[] {
  const routes: RouteRecordRaw[] = []

  const authorisedMenus = menus
    .filter((menu) => {
      // 如果菜单指定了角色要求，检查当前用户是否拥有
      if (menu.roles && menu.roles.length > 0) {
        return menu.roles.some((role) => roles.includes(role))
      }
      return true
    })
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))

  for (const menu of authorisedMenus) {
    const routePath = resolveRoutePath(parentPath, menu.path)
    const declaresChildren = 'children' in menu
    const declaredChildren = declaresChildren ? menu.children : undefined
    const hasDeclaredChildren = Array.isArray(declaredChildren) && declaredChildren.length > 0
    // 显式 children 必须是非空数组；不能把坏容器降级成带 component 的叶子。
    if (declaresChildren && !hasDeclaredChildren) continue
    const children = hasDeclaredChildren
      ? buildDynamicRoutes(declaredChildren, roles, routePath)
      : []

    // 权限过滤后没有可访问子路由的容器不可达，也不应泄露为空菜单。
    if (hasDeclaredChildren && children.length === 0) continue
    // 没有组件的叶子路由无法渲染，安全地忽略不完整的后端数据。
    if (!hasDeclaredChildren && !menu.component) continue
    const component = menu.component ? resolveComponent(menu.component) : undefined
    // 声明了不存在的组件属于坏契约，不能用通用错误页伪装成有效业务路由。
    if (menu.component && !component) continue

    const route: RouteRecordRaw = {
      path: menu.path,
      name: `${DYNAMIC_ROUTE_PREFIX}${menu.name}`,
      meta: {
        title: menu.title,
        icon: menu.icon,
        roles: menu.roles,
        hidden: menu.hidden,
        order: menu.order,
        requiresAuth: true
      }
    } as RouteRecordRaw

    if (hasDeclaredChildren) {
      route.children = children

      const childTargets = children.map((child) => resolveRoutePath(routePath, child.path))
      const requestedTarget = menu.redirect ? resolveRoutePath(routePath, menu.redirect) : undefined
      route.redirect =
        requestedTarget && childTargets.includes(requestedTarget)
          ? requestedTarget
          : childTargets[0]

      // 容器路由不需要 component（使用 RouterView），除非显式指定。
      if (component) route.component = component
    } else {
      route.component = component
    }

    routes.push(route)
  }

  return routes
}

/**
 * 将后端菜单数据递归转换为 Vue Router 路由配置。
 *
 * @param menus - 后端返回的菜单数据
 * @param roles - 当前用户的角色列表（用于过滤无权限的路由）
 */
export function generateDynamicRoutes(menus: MenuItemRaw[], roles: string[]): RouteRecordRaw[] {
  return buildDynamicRoutes(menus, roles, '')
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
  const registeredRouteNames = getRegisteredRouteNames(router)
  const namesInBatch = new Set(registeredRouteNames)
  const addedRoutes: Array<{ name: string; remove: () => void }> = []

  try {
    for (const route of routes) {
      const name = route.name as string
      if (namesInBatch.has(name)) continue

      const remove = router.addRoute(parentName, route)
      addedRoutes.push({ name, remove })
      namesInBatch.add(name)
    }
  } catch (cause) {
    const rollbackErrors: Error[] = []
    for (const addedRoute of addedRoutes.reverse()) {
      try {
        addedRoute.remove()
      } catch (rollbackCause) {
        rollbackErrors.push(
          new Error(`Failed to roll back dynamic route "${addedRoute.name}"`, {
            cause: rollbackCause
          })
        )
      }
    }
    if (registeredRouteNames.size === 0) registeredRouteNamesByRouter.delete(router)
    if (rollbackErrors.length > 0) {
      throw new AggregateError(
        [new Error('Failed to add dynamic routes', { cause }), ...rollbackErrors],
        `Failed to add dynamic routes and roll back ${rollbackErrors.length} route(s)`,
        { cause }
      )
    }
    throw cause
  }

  for (const { name } of addedRoutes) {
    registeredRouteNames.add(name)
  }
}

/**
 * 移除所有动态注册的路由（通常在登出时调用）。
 */
export function resetDynamicRoutes(router: Router): void {
  const registeredRouteNames = registeredRouteNamesByRouter.get(router)
  if (!registeredRouteNames) return

  const removalErrors: Error[] = []

  try {
    for (const name of registeredRouteNames) {
      try {
        if (router.hasRoute(name)) router.removeRoute(name)
      } catch (cause) {
        removalErrors.push(new Error(`Failed to remove dynamic route "${name}"`, { cause }))
      }
    }
  } finally {
    // 即使 Router 拒绝移除某条记录，也不能让内部注册表污染后续会话。
    registeredRouteNames.clear()
    registeredRouteNamesByRouter.delete(router)
  }

  if (removalErrors.length > 0) {
    throw new AggregateError(
      removalErrors,
      `Failed to remove ${removalErrors.length} dynamic route(s); the registry was cleared`
    )
  }
}

/**
 * 检查动态路由是否已加载。
 */
export function hasDynamicRoutes(router: Router): boolean {
  return (registeredRouteNamesByRouter.get(router)?.size ?? 0) > 0
}
