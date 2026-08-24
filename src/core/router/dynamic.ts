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
 * 菜单路由只接受可直接导航/刷新的具体 URL path：可选前导斜杠、非空 ASCII unreserved 段，
 * 不接受参数、通配符、query/hash 分隔符、空段或 `.`/`..` 点段。
 */
const CONCRETE_MENU_PATH_PATTERN =
  /^(?!\/?(?:\.{1,2})(?:\/|$))(?!.*\/(?:\.{1,2})(?:\/|$))\/?[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*$/

/**
 * 每个 Router 实例各自维护动态路由注册表。
 *
 * HMR、单元测试或多应用挂载可能同时存在多个 Router。使用模块级全局 Set 会让后创建的
 * Router 误以为路由已经注册，从而漏装路由；WeakMap 同时避免延长 Router 生命周期。
 *
 * 注册表拆分为三个互斥语义集合：
 * - active：当前会话生效的授权路由名（含嵌套子路由），守卫据此判定可达性；
 * - removable：已注册树的顶层路由名，卸载时按此集合移除（移除父记录连带子记录）；
 * - pendingRemoval：移除失败、仍物理存在于 Router 中的顶层路由名。它们不再属于当前
 *   授权（fail-closed），仅保留追踪供后续清理重试。
 */
interface DynamicRouteRegistry {
  active: Set<string>
  removable: Set<string>
  pendingRemoval: Set<string>
}

const registriesByRouter = new WeakMap<Router, DynamicRouteRegistry>()

function getRegistry(router: Router): DynamicRouteRegistry {
  let registry = registriesByRouter.get(router)
  if (!registry) {
    registry = { active: new Set(), removable: new Set(), pendingRemoval: new Set() }
    registriesByRouter.set(router, registry)
  }
  return registry
}

function deleteRegistryIfEmpty(router: Router, registry: DynamicRouteRegistry): void {
  if (
    registry.active.size === 0 &&
    registry.removable.size === 0 &&
    registry.pendingRemoval.size === 0
  ) {
    registriesByRouter.delete(router)
  }
}

/** 递归收集路由树中的全部路由名（含嵌套子路由）。 */
function collectRouteNames(route: RouteRecordRaw, into: Set<string>): void {
  if (typeof route.name === 'string') into.add(route.name)
  route.children?.forEach((child) => collectRouteNames(child, into))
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

export interface DynamicRouteTarget {
  name: string
  path: string
}

/** 返回路由树中全部命名路由及其完整路径，供授权相关 UI 状态按新树精确收敛。 */
export function getDynamicRouteTargets(
  routes: RouteRecordRaw[],
  parentPath = ''
): DynamicRouteTarget[] {
  const targets: DynamicRouteTarget[] = []
  for (const route of routes) {
    const path = resolveRoutePath(parentPath, route.path)
    if (typeof route.name === 'string') targets.push({ name: route.name, path })
    if (route.children?.length) targets.push(...getDynamicRouteTargets(route.children, path))
  }
  return targets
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
export function generateDynamicRoutes(
  menus: MenuItemRaw[],
  roles: string[],
  reservedPaths: readonly string[] = []
): RouteRecordRaw[] {
  const routes = buildDynamicRoutes(menus, roles, '')
  assertUniqueRouteNamesAndPaths(routes, '', reservedPaths)
  return routes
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
  const registry = getRegistry(router)

  // 先重试清理待移除的残留路由；清理不掉时不得在其上叠加新的授权树。
  if (registry.pendingRemoval.size > 0) {
    const staleErrors: Error[] = []
    for (const name of [...registry.pendingRemoval]) {
      try {
        if (router.hasRoute(name)) router.removeRoute(name)
        registry.pendingRemoval.delete(name)
      } catch (cause) {
        staleErrors.push(new Error(`Failed to remove stale dynamic route "${name}"`, { cause }))
      }
    }
    if (staleErrors.length > 0) {
      throw new AggregateError(
        staleErrors,
        `Failed to clear ${staleErrors.length} stale dynamic route(s) before adding new routes`
      )
    }
  }

  const namesInBatch = new Set(registry.active)
  const addedRoutes: Array<{ name: string; names: Set<string>; remove: () => void }> = []

  try {
    for (const route of routes) {
      const name = route.name as string
      if (namesInBatch.has(name)) continue

      const remove = router.addRoute(parentName, route)
      const names = new Set<string>()
      collectRouteNames(route, names)
      addedRoutes.push({ name, names, remove })
      for (const collected of names) namesInBatch.add(collected)
    }
  } catch (cause) {
    const rollbackErrors: Error[] = []
    for (const addedRoute of addedRoutes.reverse()) {
      try {
        addedRoute.remove()
      } catch (rollbackCause) {
        // remove 回调抛错时无法判断路由是否仍物理存在。将其按最坏情况隔离追踪；
        // active 尚未提交，因此守卫会 fail-closed，后续 reset/add 可安全重试清理。
        registry.pendingRemoval.add(addedRoute.name)
        rollbackErrors.push(
          new Error(`Failed to roll back dynamic route "${addedRoute.name}"`, {
            cause: rollbackCause
          })
        )
      }
    }
    deleteRegistryIfEmpty(router, registry)
    if (rollbackErrors.length > 0) {
      throw new AggregateError(
        [new Error('Failed to add dynamic routes', { cause }), ...rollbackErrors],
        `Failed to add dynamic routes and roll back ${rollbackErrors.length} route(s)`,
        { cause }
      )
    }
    throw cause
  }

  for (const { name, names } of addedRoutes) {
    registry.removable.add(name)
    for (const collected of names) registry.active.add(collected)
  }
}

/**
 * 移除所有动态注册的路由（通常在登出时调用）。
 *
 * 当前授权立即失效（active 清空），与物理移除是否成功无关；移除失败的顶层路由转入
 * pendingRemoval 隔离集合，不再被守卫视为可达，但保留追踪供后续清理重试。
 */
export function resetDynamicRoutes(router: Router): void {
  const registry = registriesByRouter.get(router)
  if (!registry) return

  registry.active.clear()

  const removalErrors: Error[] = []
  const targets = new Set([...registry.removable, ...registry.pendingRemoval])
  registry.removable.clear()

  for (const name of targets) {
    try {
      if (router.hasRoute(name)) router.removeRoute(name)
      registry.pendingRemoval.delete(name)
    } catch (cause) {
      registry.pendingRemoval.add(name)
      removalErrors.push(new Error(`Failed to remove dynamic route "${name}"`, { cause }))
    }
  }

  deleteRegistryIfEmpty(router, registry)

  if (removalErrors.length > 0) {
    throw new AggregateError(
      removalErrors,
      `Failed to remove ${removalErrors.length} dynamic route(s); they are quarantined from the active registry and tracked for retry`
    )
  }
}

/**
 * 判断指定路由名是否属于当前会话生效的授权动态路由。
 *
 * 导航守卫据此拒绝访问卸载失败后残留的孤儿路由（fail-closed）；待清理的隔离路由
 * 不视为当前授权。
 */
export function isDynamicRouteRegistered(router: Router, name: string): boolean {
  return registriesByRouter.get(router)?.active.has(name) ?? false
}

/**
 * 检查是否存在移除失败、等待重试清理的隔离路由。
 */
export function hasPendingRouteRemovals(router: Router): boolean {
  return (registriesByRouter.get(router)?.pendingRemoval.size ?? 0) > 0
}

/**
 * 解析当前授权路由树的默认落地页：按菜单顺序深度优先选取第一个可见的可执行叶子路由。
 *
 * 不再假设后端菜单一定包含 dashboard；树为空或没有可见叶子时返回 undefined。
 */
export function resolveLandingRouteName(routes: RouteRecordRaw[]): string | undefined {
  for (const route of routes) {
    // 隐藏容器整棵子树都不可作为落地页。
    if (route.meta?.hidden) continue
    if (route.children && route.children.length > 0) {
      const childLanding = resolveLandingRouteName(route.children)
      if (childLanding) return childLanding
      continue
    }
    if (route.component && typeof route.name === 'string') return route.name
  }
  return undefined
}

/**
 * 校验动态路由树只使用无参数具体路径，name 与解析后完整 path 在全树范围内唯一，
 * 且不与静态路由冲突。
 *
 * 后端菜单契约不保证唯一性；重复 name 会被 Vue Router 静默覆盖，重复 path 会造成
 * 匹配歧义，二者都属于坏契约，必须 fail-closed 抛错而不是降级放行。
 * Vue Router 默认大小写不敏感匹配，路径比较统一按小写规范化。
 *
 * @param routes - 待校验的动态路由树
 * @param parentPath - 父级路径前缀（递归内部使用）
 * @param reservedPaths - 静态路由保留路径/matcher（如 `/login`、`/:pathMatch(.*)*`）
 */
export function assertUniqueRouteNamesAndPaths(
  routes: RouteRecordRaw[],
  parentPath = '',
  reservedPaths: readonly string[] = []
): void {
  const seenNames = new Map<string, string>()
  const seenPaths = new Map<string, string>()
  const reserved = new Set(reservedPaths.map((path) => path.toLowerCase()))

  const walk = (level: RouteRecordRaw[], basePath: string): void => {
    for (const route of level) {
      const name = route.name as string
      const fullPath = resolveRoutePath(basePath, route.path)
      const pathKey = fullPath.toLowerCase()

      if (!CONCRETE_MENU_PATH_PATTERN.test(route.path)) {
        throw new Error(
          `Dynamic route path "${fullPath}" ("${name}") is not a supported concrete menu path`
        )
      }

      const nameOwner = seenNames.get(name)
      if (nameOwner !== undefined) {
        throw new Error(`Duplicate dynamic route name "${name}" ("${nameOwner}" vs "${fullPath}")`)
      }
      seenNames.set(name, fullPath)

      if (reserved.has(pathKey)) {
        throw new Error(
          `Dynamic route path "${fullPath}" ("${name}") conflicts with a static route`
        )
      }

      const pathOwner = seenPaths.get(pathKey)
      if (pathOwner !== undefined) {
        throw new Error(`Duplicate dynamic route path "${fullPath}" ("${pathOwner}" vs "${name}")`)
      }
      seenPaths.set(pathKey, name)

      if (route.children && route.children.length > 0) walk(route.children, fullPath)
    }
  }

  walk(routes, parentPath)
}

/**
 * 检查当前会话是否已有生效的动态授权路由。
 * 待清理的隔离路由不计入；新会话不会因此跳过自己的菜单加载。
 */
export function hasDynamicRoutes(router: Router): boolean {
  return (registriesByRouter.get(router)?.active.size ?? 0) > 0
}
