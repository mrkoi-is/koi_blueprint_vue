import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type { Router } from 'vue-router'
import {
  clearAuthState,
  clearLogoutCredentials,
  getAuthSessionEpoch,
  getAuthToken,
  refreshAuthSession,
  replaceAuthSession,
  runAuthCookieTransaction,
  setAuthRefreshHandler,
  setAuthToken
} from '@/core/api'
import {
  generateDynamicRoutes,
  addDynamicRoutes,
  resetDynamicRoutes,
  hasDynamicRoutes,
  resolveLandingRouteName,
  getDynamicRouteTargets
} from '@/core/router/dynamic'
import { buildMenuTree, type MenuItem as NavigationMenuItem } from '@/core/router/menu'
import { staticMenus } from '@/core/router/static-routes'
import { useTabStore } from '@/core/store/tabs'
import { storage } from '@/shared/utils'
import {
  authApi,
  type AuthenticatedUser,
  type LoginRequest,
  type LoginResponse,
  type MenuItem,
  type RefreshResponse
} from './api'

const USER_STORAGE_KEY = 'auth:user'
const MENU_STORAGE_KEY = 'auth:menus'
const MENU_PRINCIPAL_KEY = 'auth:menus:principal'
const LOGOUT_INTENT_STORAGE_KEY = 'auth:logout-intent'
const LOGOUT_INTENT_STORAGE_EVENT_KEY = `app:${LOGOUT_INTENT_STORAGE_KEY}`
const LOGOUT_INTENT_COOKIE_NAME = 'koi_logout_intent'
const LOGOUT_INTENT_BROADCAST_CHANNEL = 'koi-auth-session'
const LOGOUT_INTENT_MAX_AGE_SECONDS = 400 * 24 * 60 * 60

let externalLogoutIntentHandler: (() => void) | null = null
let logoutIntentStorageListenerInstalled = false
let logoutIntentBroadcastChannel: BroadcastChannel | null = null

function hasLogoutIntentCookie(): boolean {
  if (typeof document === 'undefined') return false
  try {
    const prefix = `${LOGOUT_INTENT_COOKIE_NAME}=`
    return document.cookie
      .split(';')
      .map((item) => item.trim())
      .some((item) => item === `${prefix}1`)
  } catch {
    return false
  }
}

function writeLogoutIntentCookie(enabled: boolean): boolean {
  if (typeof document === 'undefined') return false
  const secure = typeof window !== 'undefined' && window.location.protocol === 'https:'
  try {
    document.cookie = enabled
      ? `${LOGOUT_INTENT_COOKIE_NAME}=1; Max-Age=${LOGOUT_INTENT_MAX_AGE_SECONDS}; Path=/; SameSite=Strict${secure ? '; Secure' : ''}`
      : `${LOGOUT_INTENT_COOKIE_NAME}=; Max-Age=0; Path=/; SameSite=Strict${secure ? '; Secure' : ''}`
    return hasLogoutIntentCookie() === enabled
  } catch {
    return false
  }
}

function persistLogoutIntentMarker(): boolean {
  const localStoragePersisted = storage.set(LOGOUT_INTENT_STORAGE_KEY, true)
  const cookiePersisted = writeLogoutIntentCookie(true)
  return localStoragePersisted || cookiePersisted
}

function clearLogoutIntentMarker(): void {
  storage.remove(LOGOUT_INTENT_STORAGE_KEY)
  writeLogoutIntentCookie(false)
}

function dispatchExternalLogoutIntent(): void {
  try {
    logoutIntentBroadcastChannel?.postMessage('logout')
  } catch {
    // storage event 与持久 Cookie 仍可作为同步和恢复边界。
  }
}

function registerExternalLogoutIntentHandler(handler: () => void): void {
  externalLogoutIntentHandler = handler
  if (typeof window === 'undefined') return

  if (!logoutIntentStorageListenerInstalled) {
    window.addEventListener('storage', (event) => {
      if (event.key === LOGOUT_INTENT_STORAGE_EVENT_KEY && event.newValue === 'true') {
        externalLogoutIntentHandler?.()
      }
    })
    logoutIntentStorageListenerInstalled = true
  }

  if (!logoutIntentBroadcastChannel && typeof window.BroadcastChannel === 'function') {
    try {
      logoutIntentBroadcastChannel = new window.BroadcastChannel(LOGOUT_INTENT_BROADCAST_CHANNEL)
      logoutIntentBroadcastChannel.addEventListener('message', (event) => {
        if (event.data === 'logout') externalLogoutIntentHandler?.()
      })
    } catch {
      logoutIntentBroadcastChannel = null
    }
  }
}

function principalFingerprint(profile: AuthenticatedUser | null): string | null {
  if (!profile) return null
  return `${profile.id}:${profile.roles.slice().sort().join(',')}`
}

/** 每个 Router 的静态路由保留路径（首次动态加载前捕获，之后不再变化）。 */
const staticRoutePathsByRouter = new WeakMap<Router, string[]>()

function getStaticRoutePaths(router: Router): string[] {
  let paths = staticRoutePathsByRouter.get(router)
  if (!paths) {
    paths = router.getRoutes().map((record) => record.path)
    staticRoutePathsByRouter.set(router, paths)
  }
  return paths
}

export const useAuthStore = defineStore('modules/auth', () => {
  const initialLogoutIntent =
    storage.get<boolean>(LOGOUT_INTENT_STORAGE_KEY) === true || hasLogoutIntentCookie()
  const restoredUser = initialLogoutIntent ? null : storage.get<AuthenticatedUser>(USER_STORAGE_KEY)
  const restoredPrincipal = principalFingerprint(restoredUser)
  const storedMenuPrincipal = storage.get<string>(MENU_PRINCIPAL_KEY)
  const restoredMenus =
    restoredPrincipal && storedMenuPrincipal === restoredPrincipal
      ? (storage.get<MenuItem[]>(MENU_STORAGE_KEY) ?? [])
      : []

  if (restoredMenus.length === 0) {
    storage.remove(MENU_STORAGE_KEY)
    storage.remove(MENU_PRINCIPAL_KEY)
  }

  const user = ref<AuthenticatedUser | null>(restoredUser)
  const accessToken = ref<string | null>(getAuthToken())
  const rawMenus = shallowRef<MenuItem[]>(restoredMenus)
  const currentPrincipal = ref<string | null>(restoredMenus.length > 0 ? restoredPrincipal : null)
  const tabStore = useTabStore()
  let activeRouter: Router | null = null
  let loginAttempt = 0
  let loginInFlight = false
  let restorePromise: Promise<boolean> | null = null
  let logoutPromise: Promise<void> | null = null
  let authorizationGeneration = 0
  let dynamicRouteLoad:
    | {
        router: Router
        generation: number
        epoch: number
        principal: string | null
        forceReload: boolean
        promise: Promise<void>
      }
    | undefined
  let logoutIntent = initialLogoutIntent
  const routeMode = import.meta.env.VITE_ROUTE_MODE ?? 'dynamic'
  /** 当前授权路由树的默认落地页路由名；无授权路由时为 null。 */
  const landingRouteName = ref<string | null>(null)

  const menuTree = computed<NavigationMenuItem[]>(() => {
    if (rawMenus.value.length === 0) return []
    const routes = generateDynamicRoutes(rawMenus.value, user.value?.roles ?? [])
    return buildMenuTree(routes)
  })

  const isAuthenticated = computed(() => user.value !== null && accessToken.value !== null)

  function bindRouter(router: Router): void {
    activeRouter = router
  }

  function runCleanupStep(label: string, cleanup: () => void): void {
    try {
      cleanup()
    } catch (error) {
      console.error(`[auth] Failed to clear ${label}.`, error)
    }
  }

  function clearAuthorizationDescriptors(): void {
    rawMenus.value = []
    landingRouteName.value = null
    runCleanupStep('tabs', () => tabStore.reset())
    runCleanupStep('menu storage', () => storage.remove(MENU_STORAGE_KEY))
    runCleanupStep('menu principal storage', () => storage.remove(MENU_PRINCIPAL_KEY))
  }

  function clearAuthorizationState(router?: Router): void {
    authorizationGeneration += 1
    const targetRouter = router ?? activeRouter
    clearAuthorizationDescriptors()
    if (targetRouter) {
      runCleanupStep('dynamic routes', () => resetDynamicRoutes(targetRouter))
    }
  }

  function persistSession(
    response: LoginResponse | RefreshResponse,
    router?: Router,
    replaceSession = false
  ): void {
    const nextPrincipal = principalFingerprint(response.user)
    if (replaceSession || currentPrincipal.value !== nextPrincipal) clearAuthorizationState(router)

    if (replaceSession) replaceAuthSession(response.accessToken)
    else setAuthToken(response.accessToken)
    accessToken.value = response.accessToken
    user.value = response.user
    currentPrincipal.value = nextPrincipal
    storage.set(USER_STORAGE_KEY, response.user)
  }

  function clearLocalSession(router?: Router): void {
    runCleanupStep('HTTP authentication state', () => clearAuthState())
    clearVisibleSession(router)
  }

  function clearVisibleSession(router?: Router): void {
    accessToken.value = null
    user.value = null
    currentPrincipal.value = null
    clearAuthorizationState(router)
    runCleanupStep('user storage', () => storage.remove(USER_STORAGE_KEY))
  }

  async function refreshAccessToken(): Promise<boolean> {
    if (logoutIntent) return false
    const epoch = getAuthSessionEpoch()
    try {
      const response = await runAuthCookieTransaction('refresh', async () => {
        if (logoutIntent || epoch !== getAuthSessionEpoch()) return null
        return authApi.refresh()
      })
      if (!response) return false
      if (logoutIntent || epoch !== getAuthSessionEpoch()) return false
      persistSession(response)
      return true
    } catch {
      return false
    }
  }

  function enableAuthLifecycle(): void {
    setAuthRefreshHandler(refreshAccessToken, clearLocalSession)
  }

  function applyExternalLogoutIntent(): void {
    if (logoutIntent) return
    loginAttempt += 1
    logoutIntent = true
    setAuthRefreshHandler(null)
    runCleanupStep('HTTP authentication state', () => clearAuthState({ preserveSharedCSRF: true }))
    clearVisibleSession()
    if (activeRouter) {
      try {
        void activeRouter.replace({ name: 'login' }).catch((error) => {
          console.error('[auth] Failed to navigate an externally logged-out tab.', error)
        })
      } catch (error) {
        console.error('[auth] Failed to navigate an externally logged-out tab.', error)
      }
    }
  }

  registerExternalLogoutIntentHandler(applyExternalLogoutIntent)

  setAuthRefreshHandler(logoutIntent ? null : refreshAccessToken, clearLocalSession)

  function hasAnyRole(roles: readonly string[]): boolean {
    if (roles.length === 0) return true
    if (!user.value) return false
    return roles.some((role) => user.value?.roles.includes(role))
  }

  function loadDynamicRoutes(router: Router, forceReload = false): Promise<void> {
    bindRouter(router)
    const generationAtStart = authorizationGeneration
    const epochAtStart = getAuthSessionEpoch()
    const principalAtStart = currentPrincipal.value

    // 任意时刻同一 Router 只允许一次加载提交。上下文一致的非强制调用直接并入在途
    // 加载；强制调用或上下文已变化的调用排在在途加载结束后重新评估发起，
    // 避免普通加载与强制加载并发提交、互相覆盖。
    const inFlight = dynamicRouteLoad
    if (inFlight && inFlight.router === router) {
      const sameContext =
        inFlight.generation === generationAtStart &&
        inFlight.epoch === epochAtStart &&
        inFlight.principal === principalAtStart
      if (sameContext && (!forceReload || inFlight.forceReload)) {
        return inFlight.promise
      }
      return inFlight.promise
        .catch(() => undefined)
        .then(() => loadDynamicRoutes(router, forceReload))
    }

    if (!forceReload && hasDynamicRoutes(router)) {
      return Promise.resolve()
    }

    const reservedPaths = getStaticRoutePaths(router)
    const pending = (async () => {
      const menus =
        forceReload || rawMenus.value.length === 0
          ? routeMode === 'static'
            ? staticMenus
            : await authApi.fetchMenus()
          : rawMenus.value

      if (
        authorizationGeneration !== generationAtStart ||
        getAuthSessionEpoch() !== epochAtStart ||
        currentPrincipal.value !== principalAtStart ||
        !user.value
      ) {
        return
      }

      const routes = generateDynamicRoutes(menus, user.value.roles, reservedPaths)
      if (routes.length === 0) {
        throw new Error('Authorization menu contains no executable routes.')
      }
      const landing = resolveLandingRouteName(routes)
      if (!landing) {
        throw new Error('Authorization menu contains no visible landing route.')
      }

      // 原子替换：先卸载旧树再注册新树；卸载或注册失败时均尝试回滚旧树，
      // 保持 Router 与菜单、landing、Tabs 描述的状态一致。旧树无法完整恢复时
      // 清空描述状态，确保后续重试重新拉取菜单，而不是从缓存激活陈旧授权。
      const previousMenus = rawMenus.value
      try {
        resetDynamicRoutes(router)
        addDynamicRoutes(router, routes)
      } catch (error) {
        if (previousMenus.length > 0) {
          try {
            addDynamicRoutes(
              router,
              generateDynamicRoutes(previousMenus, user.value.roles, reservedPaths)
            )
          } catch (rollbackCause) {
            clearAuthorizationDescriptors()
            throw new AggregateError(
              [error, rollbackCause],
              'Failed to replace dynamic routes and restore the previous tree',
              { cause: rollbackCause }
            )
          }
        } else {
          clearAuthorizationDescriptors()
        }
        throw error
      }

      rawMenus.value = menus
      storage.set(MENU_STORAGE_KEY, menus)
      if (currentPrincipal.value) storage.set(MENU_PRINCIPAL_KEY, currentPrincipal.value)

      landingRouteName.value = landing
      tabStore.reconcileDynamicRoutes(getDynamicRouteTargets(routes), landing)
    })()
    const wrapped = pending.finally(() => {
      if (dynamicRouteLoad?.promise === wrapped) dynamicRouteLoad = undefined
    })
    dynamicRouteLoad = {
      router,
      generation: generationAtStart,
      epoch: epochAtStart,
      principal: principalAtStart,
      forceReload,
      promise: wrapped
    }
    return wrapped
  }

  async function login(payload: LoginRequest, router: Router): Promise<boolean> {
    if (loginInFlight) return false
    loginInFlight = true
    const attempt = ++loginAttempt
    bindRouter(router)
    try {
      const response = await runAuthCookieTransaction('login', async () => {
        if (attempt !== loginAttempt) return null
        return authApi.login(payload)
      })
      if (!response || attempt !== loginAttempt) return false

      logoutIntent = false
      clearLogoutIntentMarker()
      persistSession(response, router, true)
      enableAuthLifecycle()
      return attempt === loginAttempt
    } catch (error) {
      if (attempt !== loginAttempt) return false
      throw error
    } finally {
      loginInFlight = false
    }
  }

  function restoreSession(router: Router): Promise<boolean> {
    bindRouter(router)
    if (restorePromise) return restorePromise
    const restoreEpoch = getAuthSessionEpoch()
    const pending = (async () => {
      if (logoutIntent) {
        clearLocalSession(router)
        return false
      }

      if (!getAuthToken()) {
        const refreshed = await refreshAuthSession()
        if (logoutIntent || restoreEpoch !== getAuthSessionEpoch()) return false
        if (!refreshed) {
          clearLocalSession(router)
          return false
        }
      }

      if (logoutIntent || restoreEpoch !== getAuthSessionEpoch()) return false
      const profile = await authApi.me()
      if (logoutIntent || restoreEpoch !== getAuthSessionEpoch()) return false
      accessToken.value = getAuthToken()
      user.value = profile
      const nextPrincipal = principalFingerprint(profile)
      if (currentPrincipal.value !== nextPrincipal) clearAuthorizationState(router)
      currentPrincipal.value = nextPrincipal
      storage.set(USER_STORAGE_KEY, profile)
      return true
    })()
    const wrapped = pending.finally(() => {
      if (restorePromise === wrapped) restorePromise = null
    })
    restorePromise = wrapped
    return wrapped
  }

  function logout(router: Router): Promise<void> {
    bindRouter(router)
    if (logoutPromise) return logoutPromise
    loginAttempt += 1
    let pending: Promise<void>
    let transactionUnavailable = false
    try {
      // 先把远程注销排入同源锁队列；随后广播后产生的新登录只能排在它之后。
      pending = runAuthCookieTransaction('logout', async () => {
        try {
          await authApi.logout()
        } catch {
          // 远程撤销遵循尽力而为原则，本地失效不依赖其成功。
        } finally {
          // 必须在释放 Web Lock 前清理旧登出凭据，避免排队中的新登录先建立 Cookie。
          clearLogoutCredentials()
        }
      }).catch(() => {
        // 锁请求自身被浏览器拒绝时没有发出远程请求，可直接完成旧凭据清理。
        clearLogoutCredentials()
      })
    } catch {
      // 不支持 Web Locks 时禁止发送无锁认证请求，但仍完成本地安全登出。
      transactionUnavailable = true
      pending = Promise.resolve()
    }

    logoutIntent = true
    setAuthRefreshHandler(null)
    clearAuthState({ preserveLogoutCredentials: true })
    clearVisibleSession(router)
    const markerPersisted = persistLogoutIntentMarker()
    dispatchExternalLogoutIntent()
    if (!markerPersisted) {
      console.error(
        '[auth] Failed to persist logout intent; automatic refresh remains disabled in this tab.'
      )
    }
    if (transactionUnavailable) clearLogoutCredentials()

    const wrapped = pending.finally(() => {
      if (logoutPromise === wrapped) logoutPromise = null
    })
    logoutPromise = wrapped
    return wrapped
  }

  return {
    user,
    accessToken,
    isAuthenticated,
    menuTree,
    rawMenus,
    landingRouteName,
    hasAnyRole,
    login,
    restoreSession,
    loadDynamicRoutes,
    logout
  }
})
