import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'

/** 多标签页导航的单个标签项 */
export interface TabItem {
  /** 路由 fullPath（唯一键） */
  key: string
  /** 路由 meta.title（标签显示文字） */
  title: string
  /** 路由名称（用于 KeepAlive include） */
  name: string
  /** 路由 path */
  path: string
  /** 是否可关闭（首页不可关闭） */
  closable: boolean
  /** 路由查询参数 */
  query?: Record<string, string>
}

export interface AuthorizedRouteTarget {
  name: string
  path: string
}

/** 与 Vue Router 默认的大小写不敏感、非 strict 路径匹配语义保持一致。 */
function normalizeRoutePath(path: string): string {
  const segments = path.split('/').filter(Boolean)
  return segments.length === 0 ? '/' : `/${segments.join('/')}`.toLowerCase()
}

/**
 * 多标签页导航状态管理。
 *
 * 职责：
 * - 维护已打开的标签列表
 * - 提供 cachedViews 供 KeepAlive 使用
 * - 提供关闭/关闭其他/关闭右侧/关闭全部等操作
 */
export const useTabStore = defineStore('core/tabs', () => {
  /** 当前打开的标签页列表 */
  const tabs = ref<TabItem[]>([])
  /** 当前激活的标签 key */
  const activeKey = ref<string>('')
  /**
   * 当前会话的首页（落地页）路由名称，对应标签不可关闭。
   * 由认证 Store 在动态路由加载后按授权菜单解析设置；null 表示尚未解析，全部可关闭。
   */
  const homeRouteName = ref<string | null>(null)

  /**
   * 需要被 KeepAlive 缓存的路由名称集合。
   * 由已打开标签的 name 字段收集而来。
   */
  const cachedViews = computed<string[]>(() => tabs.value.map((tab) => tab.name).filter(Boolean))

  /**
   * 从路由对象中提取标签项信息。
   * 过滤掉无名称或无标题的路由（如重定向路由）。
   */
  function routeToTab(route: RouteLocationNormalizedLoaded): TabItem | null {
    const name = route.name as string | undefined
    const title = route.meta.title as string | undefined
    if (!name || !title) return null

    return {
      key: route.fullPath,
      title,
      name,
      path: route.path,
      closable: name !== homeRouteName.value,
      query:
        Object.keys(route.query).length > 0
          ? Object.fromEntries(
              Object.entries(route.query).filter(
                (entry): entry is [string, string] => typeof entry[1] === 'string'
              )
            )
          : undefined
    }
  }

  /**
   * 添加或激活一个标签页。
   * 如果标签已存在则仅激活；不存在则新增并激活。
   */
  function addTab(route: RouteLocationNormalizedLoaded): void {
    const tab = routeToTab(route)
    if (!tab) return

    const existing = tabs.value.find((t) => t.key === tab.key)
    if (!existing) {
      tabs.value.push(tab)
    }
    activeKey.value = tab.key
  }

  /**
   * 关闭指定标签页，返回需要导航到的目标路径。
   * 如果关闭的是当前激活的标签，则自动切换到相邻标签。
   */
  function removeTab(key: string): string | null {
    const index = tabs.value.findIndex((t) => t.key === key)
    if (index === -1) return null

    const tab = tabs.value[index]
    if (!tab.closable) return null

    tabs.value.splice(index, 1)

    // 如果关闭的是当前激活标签，导航到相邻标签
    if (activeKey.value === key) {
      const nextTab = tabs.value[index] ?? tabs.value[index - 1]
      if (nextTab) {
        activeKey.value = nextTab.key
        return nextTab.key
      }
    }
    return null
  }

  /** 关闭除指定标签外的所有标签（保留不可关闭的首页标签） */
  function removeOtherTabs(key: string): void {
    tabs.value = tabs.value.filter((t) => t.key === key || !t.closable)
    activeKey.value = key
  }

  /** 关闭指定标签右侧的所有可关闭标签 */
  function removeTabsToRight(key: string): void {
    const index = tabs.value.findIndex((t) => t.key === key)
    if (index === -1) return

    tabs.value = tabs.value.filter((t, i) => i <= index || !t.closable)

    // 如果当前激活标签被关闭了，切换到指定标签
    if (!tabs.value.find((t) => t.key === activeKey.value)) {
      activeKey.value = key
    }
  }

  /** 关闭所有可关闭标签，返回首页路径 */
  function removeAllTabs(): string | null {
    tabs.value = tabs.value.filter((t) => !t.closable)
    const homeTab = tabs.value[0]
    if (homeTab) {
      activeKey.value = homeTab.key
      return homeTab.key
    }
    return null
  }

  /** 清除当前会话的全部标签和 KeepAlive 视图。 */
  function reset(): void {
    tabs.value = []
    activeKey.value = ''
    homeRouteName.value = null
  }

  /** 设置当前会话的首页（落地页）路由名称；对应标签固定不可关闭。 */
  function setHomeRouteName(name: string | null): void {
    homeRouteName.value = name
    // 已有标签的 closable 必须按新的首页重新计算（落地页可能不是 dashboard）。
    for (const tab of tabs.value) {
      tab.closable = tab.name !== name
    }
  }

  /**
   * 按最新授权树移除已失效的动态标签和 KeepAlive 视图，并重新绑定首页。
   * 静态路由标签不属于动态授权树，保持不变。
   */
  function reconcileDynamicRoutes(
    routeTargets: readonly AuthorizedRouteTarget[],
    homeName: string | null
  ): void {
    const allowed = new Map(
      routeTargets.map((target) => [target.name, normalizeRoutePath(target.path)])
    )
    tabs.value = tabs.value.filter(
      (tab) =>
        !tab.name.startsWith('dyn:') || allowed.get(tab.name) === normalizeRoutePath(tab.path)
    )
    setHomeRouteName(homeName)

    if (!tabs.value.some((tab) => tab.key === activeKey.value)) {
      activeKey.value =
        tabs.value.find((tab) => tab.name === homeName)?.key ?? tabs.value[0]?.key ?? ''
    }
  }

  return {
    tabs,
    activeKey,
    cachedViews,
    homeRouteName,
    addTab,
    removeTab,
    removeOtherTabs,
    removeTabsToRight,
    removeAllTabs,
    reset,
    setHomeRouteName,
    reconcileDynamicRoutes
  }
})
