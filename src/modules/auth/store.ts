import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type { Router } from 'vue-router'
import { setAuthToken, setRefreshToken } from '@/core/api'
import { storage } from '@/shared/utils'
import {
  generateDynamicRoutes,
  addDynamicRoutes,
  resetDynamicRoutes,
  hasDynamicRoutes
} from '@/core/router/dynamic'
import { buildMenuTree, type MenuItem } from '@/core/router/menu'
import type { MenuItemRaw } from '@/core/router/types'
import { staticMenus } from '@/core/router/static-routes'
import { authApi, type AuthenticatedUser, type LoginRequest } from './api'

const USER_STORAGE_KEY = 'auth:user'
const MENU_STORAGE_KEY = 'auth:menus'

export const useAuthStore = defineStore('modules/auth', () => {
  const user = ref<AuthenticatedUser | null>(storage.get<AuthenticatedUser>(USER_STORAGE_KEY))
  const restoring = ref(false)

  /** 后端返回的原始菜单数据。 */
  const rawMenus = shallowRef<MenuItemRaw[]>(storage.get<MenuItemRaw[]>(MENU_STORAGE_KEY) ?? [])

  /** 已生成的菜单树（供侧边栏渲染）。 */
  const menuTree = computed<MenuItem[]>(() => {
    if (rawMenus.value.length === 0) return []
    const roles = user.value?.roles ?? []
    // 构建菜单树时需要先生成路由，再从路由树构建菜单
    const dynamicRoutes = generateDynamicRoutes(rawMenus.value, roles)
    return buildMenuTree(dynamicRoutes)
  })

  const isAuthenticated = computed(() => user.value !== null)

  function hasAnyRole(roles: readonly string[]): boolean {
    if (!roles || roles.length === 0) return true
    if (!user.value) return false
    return roles.some((role) => user.value!.roles.includes(role))
  }

  /**
   * 加载并注册动态路由。
   * 在登录后或页面刷新恢复会话后调用。
   */
  /**
   * 路由模式：static（前端定义）或 dynamic（后端 API 驱动）。
   * 由环境变量 VITE_ROUTE_MODE 控制，默认 dynamic。
   */
  const routeMode = import.meta.env.VITE_ROUTE_MODE ?? 'dynamic'

  async function loadDynamicRoutes(router: Router): Promise<void> {
    if (hasDynamicRoutes()) return

    let menus = rawMenus.value
    if (menus.length === 0) {
      if (routeMode === 'static') {
        // 静态模式：使用前端定义的路由，无需请求后端
        menus = staticMenus
      } else {
        menus = await authApi.fetchMenus()
      }
      rawMenus.value = menus
      storage.set(MENU_STORAGE_KEY, menus)
    }

    const roles = user.value?.roles ?? []
    const routes = generateDynamicRoutes(menus, roles)
    addDynamicRoutes(router, routes)
  }

  async function login(payload: LoginRequest, router: Router): Promise<void> {
    const res = await authApi.login(payload)
    setAuthToken(res.token)
    if ('refreshToken' in res && typeof res.refreshToken === 'string') {
      setRefreshToken(res.refreshToken)
    }
    user.value = res.user
    storage.set(USER_STORAGE_KEY, res.user)

    // 登录后立即加载动态路由
    await loadDynamicRoutes(router)
  }

  async function restoreSession(router: Router): Promise<void> {
    if (restoring.value) return
    restoring.value = true
    try {
      const profile = await authApi.me()
      user.value = profile
      storage.set(USER_STORAGE_KEY, profile)
      await loadDynamicRoutes(router)
    } finally {
      restoring.value = false
    }
  }

  async function logout(router: Router): Promise<void> {
    try {
      await authApi.logout()
    } catch {
      /* logout is best-effort */
    }
    setAuthToken(null)
    setRefreshToken(null)
    storage.remove(USER_STORAGE_KEY)
    storage.remove(MENU_STORAGE_KEY)
    rawMenus.value = []
    user.value = null
    resetDynamicRoutes(router)
  }

  return {
    user,
    isAuthenticated,
    menuTree,
    rawMenus,
    hasAnyRole,
    login,
    restoreSession,
    loadDynamicRoutes,
    logout
  }
})
